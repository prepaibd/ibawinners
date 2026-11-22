from datetime import UTC, datetime

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import OAuthAccount, User
from app.services.google_oauth import GoogleAuthError, GoogleIdentity


async def get_user_by_email(db: AsyncSession, email: str) -> User | None:
    return (
        await db.execute(select(User).where(func.lower(User.email) == email.lower()))
    ).scalar_one_or_none()


async def login_with_google(db: AsyncSession, ident: GoogleIdentity) -> User:
    """Find, link or create the user for a verified Google identity."""
    if not ident.email_verified:
        raise GoogleAuthError("google_email_unverified")
    now = datetime.now(UTC)

    link = (
        await db.execute(
            select(OAuthAccount).where(
                OAuthAccount.provider == "google", OAuthAccount.provider_user_id == ident.sub
            )
        )
    ).scalar_one_or_none()

    if link is not None:
        user = await db.get(User, link.user_id)
        assert user is not None
        link.email = ident.email
    else:
        user = await get_user_by_email(db, ident.email)
        if user is None:
            user = User(
                email=ident.email,
                name=(ident.name or ident.email.split("@")[0])[:100],
                email_verified_at=now,
            )
            db.add(user)
            await db.flush()
        elif user.email_verified_at is None:
            # Never auto-link to an unverified password account (pre-registration takeover).
            raise GoogleAuthError("email_not_verified")
        db.add(
            OAuthAccount(
                user_id=user.id, provider="google", provider_user_id=ident.sub, email=ident.email
            )
        )

    if not user.is_active:
        raise GoogleAuthError("account_disabled")
    user.last_login_at = now
    await db.flush()
    return user
