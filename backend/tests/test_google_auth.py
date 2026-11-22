from sqlalchemy import func, select

from app.db.session import get_sessionmaker
from app.models import OAuthAccount, User
from app.services import google_oauth
from tests.helpers import google_login, qs


async def _users() -> list[User]:
    async with get_sessionmaker()() as db:
        return list((await db.execute(select(User))).scalars())


async def test_login_redirects_to_google_with_pkce_and_state(client, monkeypatch):
    r = await client.get("/api/v1/auth/google/login")
    assert r.status_code == 302
    assert r.headers["location"].startswith("https://accounts.google.com/o/oauth2/v2/auth?")
    q = qs(r.headers["location"])
    assert q["response_type"] == "code" and q["code_challenge_method"] == "S256"
    assert q["code_challenge"] and q["state"] and q["nonce"]
    assert q["redirect_uri"] == "http://localhost:8000/api/v1/auth/google/callback"
    assert q["scope"] == "openid email profile"
    cookie = r.headers["set-cookie"]
    assert (
        "google_oauth_state=" in cookie
        and "HttpOnly" in cookie
        and "Path=/api/v1/auth/google" in cookie
    )


async def test_callback_creates_user_and_sets_cookies(client, monkeypatch):
    r = await google_login(client, monkeypatch)
    assert r.status_code == 302
    assert r.headers["location"] == "http://localhost:3000/dashboard"
    set_cookies = " | ".join(r.headers.get_list("set-cookie"))
    assert "access_token=" in set_cookies and "refresh_token=" in set_cookies
    assert "Path=/api/v1/auth" in set_cookies and "HttpOnly" in set_cookies
    assert "samesite=lax" in set_cookies.lower()

    me = await client.get("/api/v1/me")
    assert me.status_code == 200
    body = me.json()
    assert body["email"] == "ada@example.com" and body["name"] == "Ada Lovelace"
    assert body["authProvider"] == "google" and body["program"] == "mba" and body["plan"] == "free"
    assert body["emailVerified"] is True and body["locale"] == "en"
    assert "targetDate" not in body and "passwordHash" not in body and "password_hash" not in body
    users = await _users()
    assert len(users) == 1 and users[0].last_login_at is not None and users[0].password_hash is None


async def test_callback_honours_safe_next_only(client, monkeypatch):
    r = await google_login(client, monkeypatch, next_path="/en/practice")
    assert r.headers["location"] == "http://localhost:3000/en/practice"
    for bad in ["https://evil.com", "//evil.com", "/\\evil.com", "evil"]:
        r = await google_login(client, monkeypatch, next_path=bad)
        assert r.headers["location"] == "http://localhost:3000/dashboard", bad


async def test_second_login_reuses_user(client, monkeypatch):
    await google_login(client, monkeypatch)
    await google_login(client, monkeypatch)
    assert len(await _users()) == 1
    async with get_sessionmaker()() as db:
        assert (await db.execute(select(func.count()).select_from(OAuthAccount))).scalar() == 1


async def test_email_change_at_google_keeps_same_account_via_sub(client, monkeypatch):
    await google_login(client, monkeypatch, email="old@example.com")
    await google_login(client, monkeypatch, email="new@example.com")
    users = await _users()
    assert len(users) == 1 and users[0].email == "old@example.com"


async def test_links_to_existing_verified_account_case_insensitive(client, monkeypatch):
    from datetime import UTC, datetime

    async with get_sessionmaker()() as db:
        db.add(User(email="Ada@Example.com", name="Existing", email_verified_at=datetime.now(UTC)))
        await db.commit()
    r = await google_login(client, monkeypatch, email="ada@example.com")
    assert r.headers["location"].endswith("/dashboard")
    users = await _users()
    assert len(users) == 1 and users[0].name == "Existing"


async def test_never_links_to_unverified_account(client, monkeypatch):
    async with get_sessionmaker()() as db:
        db.add(User(email="ada@example.com", name="Unverified", password_hash="x"))
        await db.commit()
    r = await google_login(client, monkeypatch)
    assert r.headers["location"] == "http://localhost:3000/login?error=email_not_verified"
    assert "access_token" not in " ".join(r.headers.get_list("set-cookie"))
    assert len(await _users()) == 1


async def test_google_unverified_email_rejected(client, monkeypatch):
    r = await google_login(client, monkeypatch, verified=False)
    assert r.headers["location"].endswith("/login?error=google_email_unverified")
    assert await _users() == []


async def test_state_mismatch_rejected(client, monkeypatch):
    await client.get("/api/v1/auth/google/login")
    r = await client.get("/api/v1/auth/google/callback", params={"code": "c", "state": "forged"})
    assert r.headers["location"].endswith("/login?error=invalid_state")


async def test_callback_without_cookie_rejected(client):
    r = await client.get("/api/v1/auth/google/callback", params={"code": "c", "state": "s"})
    assert r.headers["location"].endswith("/login?error=invalid_state")


async def test_user_denied_at_google(client):
    r = await client.get("/api/v1/auth/google/callback", params={"error": "access_denied"})
    assert r.headers["location"].endswith("/login?error=google_denied")


async def test_exchange_failure_redirects_with_error(client, monkeypatch):
    r = await client.get("/api/v1/auth/google/login")
    state = qs(r.headers["location"])["state"]

    async def boom(code, verifier):
        raise google_oauth.GoogleAuthError("google_exchange_failed")

    monkeypatch.setattr(google_oauth, "exchange_code", boom)
    r = await client.get("/api/v1/auth/google/callback", params={"code": "c", "state": state})
    assert r.headers["location"].endswith("/login?error=google_exchange_failed")


async def test_not_configured_redirects_with_error(client, monkeypatch):
    from app.core.config import get_settings

    monkeypatch.setattr(get_settings(), "google_client_id", "")
    r = await client.get("/api/v1/auth/google/login")
    assert r.headers["location"].endswith("/login?error=google_not_configured")


async def test_deactivated_user_cannot_sign_in(client, monkeypatch):
    await google_login(client, monkeypatch)
    async with get_sessionmaker()() as db:
        u = (await db.execute(select(User))).scalar_one()
        u.is_active = False
        await db.commit()
    client.cookies.clear()
    r = await google_login(client, monkeypatch)
    assert r.headers["location"].endswith("/login?error=account_disabled")


async def test_verify_id_token_rejects_bad_token_and_nonce(monkeypatch):
    from google.oauth2 import id_token

    def fake_verify(token, request, audience):
        return {
            "sub": "1",
            "email": "A@X.com",
            "email_verified": True,
            "nonce": "right",
            "name": "A",
        }

    monkeypatch.setattr(id_token, "verify_oauth2_token", fake_verify)
    ident = await google_oauth.verify_id_token("t", "right")
    assert ident.email == "a@x.com"
    try:
        await google_oauth.verify_id_token("t", "wrong")
        raise AssertionError("expected nonce failure")
    except google_oauth.GoogleAuthError as e:
        assert e.code == "invalid_id_token"

    def bad(token, request, audience):
        raise ValueError("bad signature")

    monkeypatch.setattr(id_token, "verify_oauth2_token", bad)
    try:
        await google_oauth.verify_id_token("t", "right")
        raise AssertionError("expected failure")
    except google_oauth.GoogleAuthError as e:
        assert e.code == "invalid_id_token"
