from datetime import UTC, datetime, timedelta

import jwt
from sqlalchemy import select

from app.core.config import get_settings
from app.db.session import get_sessionmaker
from app.models import Session, User
from tests.helpers import google_login


async def _sessions() -> list[Session]:
    async with get_sessionmaker()() as db:
        return list((await db.execute(select(Session))).scalars())


async def test_me_requires_auth(client):
    r = await client.get("/api/v1/me")
    assert r.status_code == 401
    assert r.json() == {
        "error": {"code": "not_authenticated", "message": "Authentication required."}
    }


async def test_refresh_token_stored_hashed_only(client, monkeypatch):
    await google_login(client, monkeypatch)
    raw = client.cookies.get("refresh_token")
    s = (await _sessions())[0]
    assert raw and s.token_hash != raw and len(s.token_hash) == 64


async def test_refresh_rotates_token(client, monkeypatch):
    await google_login(client, monkeypatch)
    old = client.cookies.get("refresh_token")
    r = await client.post("/api/v1/auth/refresh")
    assert r.status_code == 200 and r.json()["email"] == "ada@example.com"
    new = client.cookies.get("refresh_token")
    assert new and new != old
    sessions = await _sessions()
    assert len(sessions) == 2
    revoked = next(s for s in sessions if s.revoked_at)
    assert revoked.replaced_by_id is not None
    assert (await client.get("/api/v1/me")).status_code == 200


async def test_refresh_reuse_revokes_all_sessions(client, monkeypatch):
    await google_login(client, monkeypatch)
    stolen = client.cookies.get("refresh_token")
    await client.post("/api/v1/auth/refresh")  # legit rotation
    assert (await client.get("/api/v1/me")).status_code == 200

    # Attacker replays the old, already-rotated token.
    client.cookies.set("refresh_token", stolen, path="/api/v1/auth")
    r = await client.post("/api/v1/auth/refresh")
    assert r.status_code == 401 and r.json()["error"]["code"] == "invalid_refresh_token"
    assert all(s.revoked_at for s in await _sessions())

    # The legit user's access token is dead too (session revoked) and so is their new refresh token.
    r = await client.get("/api/v1/me")
    assert r.status_code in (401,)


async def test_refresh_without_or_with_bad_cookie(client):
    r = await client.post("/api/v1/auth/refresh")
    assert r.status_code == 401 and r.json()["error"]["code"] == "invalid_refresh_token"
    client.cookies.set("refresh_token", "garbage", path="/api/v1/auth")
    r = await client.post("/api/v1/auth/refresh")
    assert r.status_code == 401


async def test_expired_refresh_token_rejected(client, monkeypatch):
    await google_login(client, monkeypatch)
    async with get_sessionmaker()() as db:
        s = (await db.execute(select(Session))).scalar_one()
        s.expires_at = datetime.now(UTC) - timedelta(seconds=1)
        await db.commit()
    r = await client.post("/api/v1/auth/refresh")
    assert r.status_code == 401


async def test_logout_revokes_session_and_clears_cookies(client, monkeypatch):
    await google_login(client, monkeypatch)
    access = client.cookies.get("access_token")
    r = await client.post("/api/v1/auth/logout")
    assert r.status_code == 204
    assert (await _sessions())[0].revoked_at is not None
    # Even a copy of the old access token no longer works.
    client.cookies.clear()
    client.cookies.set("access_token", access, path="/")
    r = await client.get("/api/v1/me")
    assert r.status_code == 401 and r.json()["error"]["code"] == "session_revoked"


async def test_logout_is_idempotent_when_signed_out(client):
    assert (await client.post("/api/v1/auth/logout")).status_code == 204


async def test_logout_all_revokes_every_session(client, monkeypatch):
    await google_login(client, monkeypatch)
    # second device
    from httpx import ASGITransport, AsyncClient

    from app.main import create_app

    async with AsyncClient(
        transport=ASGITransport(app=create_app()),
        base_url="http://localhost:8000",
        headers={"Origin": "http://localhost:3000"},
    ) as other:
        await google_login(other, monkeypatch)
        assert len(await _sessions()) == 2
        assert (await client.post("/api/v1/auth/logout-all")).status_code == 204
        assert all(s.revoked_at for s in await _sessions())
        assert (await other.get("/api/v1/me")).status_code == 401


async def test_expired_and_tampered_access_tokens(client, monkeypatch):
    await google_login(client, monkeypatch)
    s = get_settings()
    claims = jwt.decode(client.cookies.get("access_token"), s.jwt_secret, algorithms=["HS256"])
    expired = jwt.encode(
        {**claims, "exp": int(datetime.now(UTC).timestamp()) - 10}, s.jwt_secret, "HS256"
    )
    client.cookies.set("access_token", expired, path="/")
    r = await client.get("/api/v1/me")
    assert r.status_code == 401 and r.json()["error"]["code"] == "token_expired"

    forged = jwt.encode(claims, "wrong-secret-wrong-secret-wrong-secret", "HS256")
    client.cookies.set("access_token", forged, path="/")
    r = await client.get("/api/v1/me")
    assert r.status_code == 401 and r.json()["error"]["code"] == "invalid_token"


async def test_csrf_rejects_missing_or_foreign_origin(client, monkeypatch):
    await google_login(client, monkeypatch)
    for headers in ({"Origin": "https://evil.example"}, {"Origin": ""}):
        r = await client.post("/api/v1/auth/logout-all", headers=headers)
        assert r.status_code == 403 and r.json()["error"]["code"] == "csrf_failed"
    # Referer fallback is accepted when Origin is absent.
    r = await client.post(
        "/api/v1/auth/logout-all",
        headers={"Origin": "", "Referer": "http://localhost:3000/settings"},
    )
    assert r.status_code == 204


async def test_cors_allows_only_frontend_origin(client):
    ok = await client.options(
        "/api/v1/me",
        headers={"Origin": "http://localhost:3000", "Access-Control-Request-Method": "GET"},
    )
    assert ok.headers["access-control-allow-origin"] == "http://localhost:3000"
    assert ok.headers["access-control-allow-credentials"] == "true"
    bad = await client.options(
        "/api/v1/me",
        headers={"Origin": "https://evil.example", "Access-Control-Request-Method": "GET"},
    )
    assert "access-control-allow-origin" not in bad.headers


async def test_rate_limit_hit(client):
    from app.core.ratelimit import limiter

    limiter.enabled = True
    limiter.reset()
    try:
        codes = [(await client.get("/api/v1/auth/google/login")).status_code for _ in range(31)]
        assert codes[:30] == [302] * 30
        r = await client.get("/api/v1/auth/google/login")
        assert r.status_code == 429 and r.json()["error"]["code"] == "rate_limited"
    finally:
        limiter.enabled = False
        limiter.reset()


async def test_inactive_user_session_rejected(client, monkeypatch):
    await google_login(client, monkeypatch)
    async with get_sessionmaker()() as db:
        u = (await db.execute(select(User))).scalar_one()
        u.is_active = False
        await db.commit()
    assert (await client.get("/api/v1/me")).status_code == 401
