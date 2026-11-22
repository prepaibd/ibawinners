"""Google OAuth 2.0 authorization-code flow with PKCE, run server-side."""

import asyncio
import base64
import hashlib
import secrets
import time
from dataclasses import dataclass
from urllib.parse import urlencode

import httpx
import jwt
from google.auth.transport import requests as google_requests
from google.oauth2 import id_token as google_id_token

from app.core.config import get_settings

AUTH_ENDPOINT = "https://accounts.google.com/o/oauth2/v2/auth"
TOKEN_ENDPOINT = "https://oauth2.googleapis.com/token"
STATE_COOKIE = "google_oauth_state"
STATE_COOKIE_PATH = "/api/v1/auth/google"
STATE_TTL_SECONDS = 600


class GoogleAuthError(Exception):
    def __init__(self, code: str) -> None:
        super().__init__(code)
        self.code = code


@dataclass
class GoogleIdentity:
    sub: str
    email: str
    email_verified: bool
    name: str | None


@dataclass
class OAuthStart:
    url: str
    cookie_value: str


def safe_next(value: str | None) -> str:
    """Only same-site relative paths; anything else falls back to /dashboard."""
    if value and value.startswith("/") and not value.startswith("//") and "\\" not in value:
        return value
    return "/dashboard"


def _challenge(verifier: str) -> str:
    digest = hashlib.sha256(verifier.encode()).digest()
    return base64.urlsafe_b64encode(digest).rstrip(b"=").decode()


def start(next_path: str | None) -> OAuthStart:
    s = get_settings()
    if not s.google_client_id or not s.google_client_secret:
        raise GoogleAuthError("google_not_configured")
    state, verifier, nonce = (
        secrets.token_urlsafe(32),
        secrets.token_urlsafe(64),
        secrets.token_urlsafe(16),
    )
    cookie = jwt.encode(
        {
            "state": state,
            "verifier": verifier,
            "nonce": nonce,
            "next": safe_next(next_path),
            "exp": int(time.time()) + STATE_TTL_SECONDS,
        },
        s.session_secret,
        algorithm="HS256",
    )
    params = {
        "client_id": s.google_client_id,
        "redirect_uri": s.google_redirect_uri,
        "response_type": "code",
        "scope": "openid email profile",
        "state": state,
        "nonce": nonce,
        "code_challenge": _challenge(verifier),
        "code_challenge_method": "S256",
        "access_type": "online",
        "prompt": "select_account",
    }
    return OAuthStart(url=f"{AUTH_ENDPOINT}?{urlencode(params)}", cookie_value=cookie)


def read_state_cookie(cookie_value: str | None, state_param: str | None) -> dict:
    """Validate the signed cookie and that it matches the `state` Google echoed back."""
    if not cookie_value or not state_param:
        raise GoogleAuthError("invalid_state")
    try:
        data = jwt.decode(cookie_value, get_settings().session_secret, algorithms=["HS256"])
    except jwt.PyJWTError as exc:
        raise GoogleAuthError("invalid_state") from exc
    if not secrets.compare_digest(data["state"], state_param):
        raise GoogleAuthError("invalid_state")
    return data


async def exchange_code(code: str, verifier: str) -> str:
    """Trade the authorization code for Google's ID token."""
    s = get_settings()
    try:
        async with httpx.AsyncClient(timeout=10) as client:
            resp = await client.post(
                TOKEN_ENDPOINT,
                data={
                    "code": code,
                    "client_id": s.google_client_id,
                    "client_secret": s.google_client_secret,
                    "redirect_uri": s.google_redirect_uri,
                    "grant_type": "authorization_code",
                    "code_verifier": verifier,
                },
            )
    except httpx.HTTPError as exc:
        raise GoogleAuthError("google_unavailable") from exc
    if resp.status_code != 200 or "id_token" not in resp.json():
        raise GoogleAuthError("google_exchange_failed")
    return resp.json()["id_token"]


async def verify_id_token(token: str, nonce: str) -> GoogleIdentity:
    s = get_settings()
    try:
        claims = await asyncio.to_thread(
            google_id_token.verify_oauth2_token,
            token,
            google_requests.Request(),
            s.google_client_id,
        )
    except ValueError as exc:
        raise GoogleAuthError("invalid_id_token") from exc
    if claims.get("nonce") != nonce:
        raise GoogleAuthError("invalid_id_token")
    if not claims.get("sub") or not claims.get("email"):
        raise GoogleAuthError("invalid_id_token")
    return GoogleIdentity(
        sub=claims["sub"],
        email=claims["email"].lower(),
        email_verified=bool(claims.get("email_verified")),
        name=claims.get("name"),
    )
