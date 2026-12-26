import uuid
from datetime import UTC, datetime
from typing import Annotated

import jwt
from fastapi import Depends, Request
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.errors import AppError
from app.core.security import ACCESS_COOKIE, decode_access_token
from app.db.session import session_iter
from app.models import Plan, Session, User

DbSession = Annotated[AsyncSession, Depends(session_iter)]


async def _enforce_plan_expiry(db: AsyncSession, user: User, now: datetime) -> None:
    """Downgrade an expired Premium account back to Free as soon as it is loaded."""
    if (
        user.plan == Plan.premium
        and user.plan_renews_at is not None
        and user.plan_renews_at <= now
    ):
        user.plan = Plan.free
        await db.commit()
        await db.refresh(user)


async def get_auth(request: Request, db: DbSession) -> tuple[User, Session]:
    token = request.cookies.get(ACCESS_COOKIE)
    if not token:
        raise AppError(401, "not_authenticated", "Authentication required.")
    try:
        claims = decode_access_token(token)
        user_id, session_id = uuid.UUID(claims["sub"]), uuid.UUID(claims["sid"])
    except jwt.ExpiredSignatureError as exc:
        raise AppError(401, "token_expired", "Access token expired.") from exc
    except (jwt.PyJWTError, KeyError, ValueError) as exc:
        raise AppError(401, "invalid_token", "Invalid access token.") from exc

    # Checking the session row makes logout / logout-all take effect immediately.
    session = await db.get(Session, session_id)
    now = datetime.now(UTC)
    if (
        session is None
        or session.user_id != user_id
        or session.revoked_at is not None
        or session.expires_at <= now
    ):
        raise AppError(401, "session_revoked", "Session is no longer valid.")
    user = await db.get(User, user_id)
    if user is None or not user.is_active:
        raise AppError(401, "not_authenticated", "Authentication required.")
    await _enforce_plan_expiry(db, user, now)
    return user, session


Auth = Annotated[tuple[User, Session], Depends(get_auth)]


async def get_current_user(auth: Auth) -> User:
    return auth[0]


CurrentUser = Annotated[User, Depends(get_current_user)]


async def get_optional_user(request: Request, db: DbSession) -> User | None:
    """Return the signed-in User if a valid session cookie is present, else None."""
    token = request.cookies.get(ACCESS_COOKIE)
    if not token:
        return None
    try:
        claims = decode_access_token(token)
        user_id, session_id = uuid.UUID(claims["sub"]), uuid.UUID(claims["sid"])
    except (jwt.PyJWTError, KeyError, ValueError):
        return None

    session = await db.get(Session, session_id)
    now = datetime.now(UTC)
    if (
        session is None
        or session.user_id != user_id
        or session.revoked_at is not None
        or session.expires_at <= now
    ):
        return None
    user = await db.get(User, user_id)
    if user is None or not user.is_active:
        return None
    await _enforce_plan_expiry(db, user, now)
    return user


OptionalUser = Annotated[User | None, Depends(get_optional_user)]


async def require_verified(user: CurrentUser) -> User:
    if user.email_verified_at is None:
        raise AppError(403, "email_not_verified", "Please verify your email address.")
    return user


VerifiedUser = Annotated[User, Depends(require_verified)]


async def require_admin(user: CurrentUser) -> User:
    if not get_settings().is_admin_email(user.email):
        raise AppError(403, "admin_required", "Administrator access is required.")
    return user


AdminUser = Annotated[User, Depends(require_admin)]
