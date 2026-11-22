"""Refresh-token sessions: create, rotate (with reuse detection), revoke."""

import uuid
from datetime import UTC, datetime, timedelta

from fastapi import Request
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.errors import AppError
from app.core.security import hash_token, new_opaque_token
from app.models import Session, User


def _now() -> datetime:
    return datetime.now(UTC)


def _client_meta(request: Request) -> dict:
    ip = request.client.host if request.client else None
    ua = request.headers.get("user-agent")
    return {"ip": ip, "user_agent": ua[:512] if ua else None}


async def create_session(db: AsyncSession, user: User, request: Request) -> tuple[Session, str]:
    raw = new_opaque_token()
    session = Session(
        user_id=user.id,
        token_hash=hash_token(raw),
        expires_at=_now() + timedelta(days=get_settings().refresh_token_ttl_days),
        **_client_meta(request),
    )
    db.add(session)
    await db.flush()
    return session, raw


async def revoke_all_sessions(
    db: AsyncSession, user_id: uuid.UUID, *, except_id: uuid.UUID | None = None
) -> None:
    stmt = (
        update(Session)
        .where(Session.user_id == user_id, Session.revoked_at.is_(None))
        .values(revoked_at=_now())
    )
    if except_id:
        stmt = stmt.where(Session.id != except_id)
    await db.execute(stmt)


async def revoke_session(db: AsyncSession, session_id: uuid.UUID) -> None:
    await db.execute(
        update(Session)
        .where(Session.id == session_id, Session.revoked_at.is_(None))
        .values(revoked_at=_now())
    )


async def rotate_session(
    db: AsyncSession, raw_token: str, request: Request
) -> tuple[User, Session, str]:
    """Swap a valid refresh token for a new one. Reuse of a rotated token revokes everything."""
    invalid = AppError(401, "invalid_refresh_token", "Please sign in again.")
    old = (
        await db.execute(
            select(Session).where(Session.token_hash == hash_token(raw_token)).with_for_update()
        )
    ).scalar_one_or_none()
    if old is None:
        raise invalid

    if old.revoked_at is not None:
        if old.replaced_by_id is not None:
            # A token that was already rotated is being replayed: assume theft.
            await revoke_all_sessions(db, old.user_id)
            await db.commit()
        raise invalid
    if old.expires_at <= _now():
        raise invalid

    user = await db.get(User, old.user_id)
    if user is None or not user.is_active:
        raise invalid

    new, raw = await create_session(db, user, request)
    old.revoked_at = _now()
    old.replaced_by_id = new.id
    return user, new, raw
