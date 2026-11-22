from urllib.parse import parse_qs, urlsplit

from app.services import google_oauth
from app.services.google_oauth import GoogleIdentity


def qs(url: str) -> dict[str, str]:
    return {k: v[0] for k, v in parse_qs(urlsplit(url).query).items()}


async def google_login(
    client,
    monkeypatch,
    *,
    sub="g-123",
    email="ada@example.com",
    verified=True,
    name="Ada Lovelace",
    next_path=None,
):
    """Drive /google/login + /google/callback with Google mocked; returns the callback response."""
    params = {"next": next_path} if next_path else {}
    r = await client.get("/api/v1/auth/google/login", params=params)
    assert r.status_code == 302, r.text
    state = qs(r.headers["location"])["state"]

    async def fake_exchange(code, verifier):
        assert code == "auth-code" and verifier
        return "fake-id-token"

    async def fake_verify(token, nonce):
        assert token == "fake-id-token" and nonce
        return GoogleIdentity(sub=sub, email=email, email_verified=verified, name=name)

    monkeypatch.setattr(google_oauth, "exchange_code", fake_exchange)
    monkeypatch.setattr(google_oauth, "verify_id_token", fake_verify)
    return await client.get(
        "/api/v1/auth/google/callback", params={"code": "auth-code", "state": state}
    )
