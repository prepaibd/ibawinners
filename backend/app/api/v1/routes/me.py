from datetime import UTC, datetime, timedelta

from fastapi import APIRouter, Response
from sqlalchemy import delete

from app.api.deps import CurrentUser, DbSession
from app.core.errors import AppError
from app.core.security import clear_auth_cookies
from app.models import User
from app.schemas.user import UpdateMeRequest, UserOut

router = APIRouter(prefix="/me", tags=["me"])

# Google-only users have no password to confirm, so deletion needs a recent sign-in instead.
RECENT_LOGIN = timedelta(minutes=10)


@router.get("", response_model=UserOut, response_model_exclude_none=True)
async def get_me(user: CurrentUser) -> User:
    return user


@router.patch("", response_model=UserOut, response_model_exclude_none=True)
async def update_me(body: UpdateMeRequest, user: CurrentUser, db: DbSession) -> User:
    sent = body.model_fields_set
    if "name" in sent and body.name is not None:
        user.name = body.name
    if "program" in sent and body.program is not None:
        user.program = body.program
    if "target_date" in sent:  # explicit null clears it
        user.target_date = body.target_date
    if "locale" in sent and body.locale is not None:
        user.locale = body.locale
    await db.commit()
    await db.refresh(user)
    return user


@router.delete("", status_code=204)
async def delete_me(user: CurrentUser, db: DbSession) -> Response:
    if user.password_hash is None:
        recent = user.last_login_at and datetime.now(UTC) - user.last_login_at <= RECENT_LOGIN
        if not recent:
            raise AppError(
                403, "reauth_required", "Please sign in again before deleting your account."
            )
    else:
        # Password accounts will confirm with `password` once those flows are enabled.
        raise AppError(403, "reauth_required", "Password confirmation is required.")
    await db.execute(delete(User).where(User.id == user.id))  # sessions/oauth cascade
    await db.commit()
    resp = Response(status_code=204)
    clear_auth_cookies(resp)
    return resp
