import logging
from urllib.parse import quote

from fastapi import APIRouter, Request, Response
from fastapi.responses import RedirectResponse
from sqlalchemy import select

from app.api.deps import Auth, DbSession
from app.core.config import get_settings
from app.core.errors import AppError
from app.core.ratelimit import limiter
from app.core.security import (
    REFRESH_COOKIE,
    clear_auth_cookies,
    create_access_token,
    hash_token,
    set_auth_cookies,
)
from app.models import Session
from app.schemas.user import UserOut
from app.services import auth as auth_service
from app.services import google_oauth
from app.services import tokens as token_service

log = logging.getLogger(__name__)
router = APIRouter(prefix="/auth", tags=["auth"])


# --- Email/password flows: DEFERRED (Google sign-in only for now) -----------------------------
# Planned, intentionally not registered yet. Models/columns (users.password_hash,
# one_time_tokens) already exist so enabling these needs no migration:
#   POST /auth/signup                  POST /auth/forgot-password
#   POST /auth/login                   POST /auth/reset-password
#   POST /auth/change-password        POST /auth/verify-email/request | /confirm
# See docs/auth.md ("Deferred").
# -----------------------------------------------------------------------------------------------


def _login_error(code: str) -> RedirectResponse:
    resp = RedirectResponse(
        f"{get_settings().frontend_url}/login?error={quote(code)}", status_code=302
    )
    resp.delete_cookie(google_oauth.STATE_COOKIE, path=google_oauth.STATE_COOKIE_PATH)
    return resp


@router.get("/google/login")
@limiter.limit("30/minute")
async def google_login(request: Request, next: str | None = None) -> RedirectResponse:
    try:
        started = google_oauth.start(next)
    except google_oauth.GoogleAuthError as exc:
        return _login_error(exc.code)
    resp = RedirectResponse(started.url, status_code=302)
    resp.set_cookie(
        google_oauth.STATE_COOKIE,
        started.cookie_value,
        max_age=google_oauth.STATE_TTL_SECONDS,
        path=google_oauth.STATE_COOKIE_PATH,
        httponly=True,
        samesite="lax",  # must be Lax: Google redirects back via a cross-site top-level GET
        secure=get_settings().is_production,
    )
    return resp


@router.get("/google/callback")
@limiter.limit("30/minute")
async def google_callback(
    request: Request,
    db: DbSession,
    code: str | None = None,
    state: str | None = None,
    error: str | None = None,
) -> RedirectResponse:
    if error:
        return _login_error("google_denied")
    try:
        data = google_oauth.read_state_cookie(request.cookies.get(google_oauth.STATE_COOKIE), state)
        if not code:
            raise google_oauth.GoogleAuthError("google_exchange_failed")
        id_token = await google_oauth.exchange_code(code, data["verifier"])
        identity = await google_oauth.verify_id_token(id_token, data["nonce"])
        user = await auth_service.login_with_google(db, identity)
        session, refresh = await token_service.create_session(db, user, request)
        await db.commit()
    except google_oauth.GoogleAuthError as exc:
        await db.rollback()
        log.info("google login failed: %s", exc.code)
        return _login_error(exc.code)

    resp = RedirectResponse(f"{get_settings().frontend_url}{data['next']}", status_code=302)
    set_auth_cookies(resp, create_access_token(user.id, session.id), refresh)
    resp.delete_cookie(google_oauth.STATE_COOKIE, path=google_oauth.STATE_COOKIE_PATH)
    return resp


@router.post("/refresh", response_model=UserOut, response_model_exclude_none=True)
@limiter.limit("60/minute")
async def refresh(request: Request, response: Response, db: DbSession) -> UserOut:
    raw = request.cookies.get(REFRESH_COOKIE)
    if not raw:
        raise AppError(401, "invalid_refresh_token", "Please sign in again.")
    try:
        user, session, new_raw = await token_service.rotate_session(db, raw, request)
    except AppError:
        # Cookies are dead either way; make the browser drop them.
        clear_auth_cookies(response)
        await db.commit()
        raise
    await db.commit()
    set_auth_cookies(response, create_access_token(user.id, session.id), new_raw)
    return UserOut.model_validate(user)


@router.post("/logout", status_code=204)
async def logout(request: Request, db: DbSession) -> Response:
    """Idempotent: revokes the current session if one can be identified, always clears cookies."""
    resp = Response(status_code=204)
    raw = request.cookies.get(REFRESH_COOKIE)
    if raw:
        session = (
            await db.execute(select(Session).where(Session.token_hash == hash_token(raw)))
        ).scalar_one_or_none()
        if session:
            await token_service.revoke_session(db, session.id)
            await db.commit()
    clear_auth_cookies(resp)
    return resp


@router.post("/logout-all", status_code=204)
async def logout_all(auth: Auth, db: DbSession) -> Response:
    user, _ = auth
    await token_service.revoke_all_sessions(db, user.id)
    await db.commit()
    resp = Response(status_code=204)
    clear_auth_cookies(resp)
    return resp
