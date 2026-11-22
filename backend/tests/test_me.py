from datetime import UTC, datetime, timedelta

from sqlalchemy import func, select

from app.db.session import get_sessionmaker
from app.models import OAuthAccount, Session, User
from tests.helpers import google_login


async def test_patch_me_updates_profile(client, monkeypatch):
    await google_login(client, monkeypatch)
    r = await client.patch(
        "/api/v1/me",
        json={"name": "  Ada L  ", "program": "bba", "targetDate": "2027-01-15", "locale": "bn"},
    )
    assert r.status_code == 200
    body = r.json()
    assert body["name"] == "Ada L" and body["program"] == "bba"
    assert body["targetDate"] == "2027-01-15" and body["locale"] == "bn"
    assert (await client.get("/api/v1/me")).json()["targetDate"] == "2027-01-15"


async def test_patch_me_partial_and_clear_target_date(client, monkeypatch):
    await google_login(client, monkeypatch)
    await client.patch("/api/v1/me", json={"targetDate": "2027-01-15"})
    r = await client.patch("/api/v1/me", json={"name": "New"})
    assert r.json()["targetDate"] == "2027-01-15" and r.json()["name"] == "New"
    r = await client.patch("/api/v1/me", json={"targetDate": None})
    assert "targetDate" not in r.json()


async def test_patch_me_validation_uses_error_envelope(client, monkeypatch):
    await google_login(client, monkeypatch)
    for payload in ({"program": "phd"}, {"name": "   "}, {"locale": "fr"}, {"targetDate": "soon"}):
        r = await client.patch("/api/v1/me", json=payload)
        assert r.status_code == 422, payload
        err = r.json()["error"]
        assert err["code"] == "validation_error" and err["details"]


async def test_patch_me_cannot_change_plan_or_email(client, monkeypatch):
    await google_login(client, monkeypatch)
    r = await client.patch("/api/v1/me", json={"plan": "premium", "email": "x@y.com"})
    assert r.status_code == 200
    assert r.json()["plan"] == "free" and r.json()["email"] == "ada@example.com"


async def test_delete_me_after_recent_login(client, monkeypatch):
    await google_login(client, monkeypatch)
    r = await client.delete("/api/v1/me")
    assert r.status_code == 204
    async with get_sessionmaker()() as db:
        for model in (User, OAuthAccount, Session):
            assert (await db.execute(select(func.count()).select_from(model))).scalar() == 0
    assert (await client.get("/api/v1/me")).status_code == 401


async def test_delete_me_requires_recent_login(client, monkeypatch):
    await google_login(client, monkeypatch)
    async with get_sessionmaker()() as db:
        u = (await db.execute(select(User))).scalar_one()
        u.last_login_at = datetime.now(UTC) - timedelta(minutes=30)
        await db.commit()
    r = await client.delete("/api/v1/me")
    assert r.status_code == 403 and r.json()["error"]["code"] == "reauth_required"
    async with get_sessionmaker()() as db:
        assert (await db.execute(select(func.count()).select_from(User))).scalar() == 1


async def test_signed_out_me_endpoints_401(client):
    assert (await client.patch("/api/v1/me", json={"name": "x"})).status_code == 401
    assert (await client.delete("/api/v1/me")).status_code == 401
    assert (await client.post("/api/v1/auth/logout-all")).status_code == 401


async def test_password_flows_are_not_exposed(client):
    for path in ("signup", "login", "forgot-password", "reset-password", "change-password"):
        r = await client.post(f"/api/v1/auth/{path}", json={})
        assert r.status_code in (404, 405), path
