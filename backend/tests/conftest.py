import asyncio
import os
from collections.abc import AsyncIterator

import asyncpg
import pytest_asyncio
from httpx import ASGITransport, AsyncClient
from sqlalchemy import text

BASE_URL = os.environ.get("TEST_DATABASE_ADMIN_URL", "postgresql://iba:iba@localhost:5432/postgres")
TEST_DB = "iba_winners_test"

os.environ["ENVIRONMENT"] = "test"
os.environ["DATABASE_URL"] = (
    BASE_URL.rsplit("/", 1)[0].replace("postgresql://", "postgresql+asyncpg://") + f"/{TEST_DB}"
)
os.environ["RATE_LIMIT_ENABLED"] = "false"
os.environ["GOOGLE_CLIENT_ID"] = "test-client-id"
os.environ["GOOGLE_CLIENT_SECRET"] = "test-client-secret"
os.environ["GOOGLE_REDIRECT_URI"] = "http://localhost:8000/api/v1/auth/google/callback"
os.environ["JWT_SECRET"] = "test-jwt-secret-test-jwt-secret-0123"
os.environ["SESSION_SECRET"] = "test-session-secret-test-session-0123"
os.environ["FRONTEND_URL"] = "http://localhost:3000"
os.environ["FRONTEND_ORIGIN"] = "http://localhost:3000"
# Ask AI tests mock app.services.gemini.generate; this only makes the feature "configured".
os.environ["GEMINI_API_KEY"] = "test-gemini-key"
os.environ["GEMINI_MODEL"] = "test-model"
os.environ["BKASH_NUMBER"] = "01700000001"
os.environ["NAGAD_NUMBER"] = "01800000002"
os.environ["ADMIN_EMAILS"] = "admin@example.com"

from alembic.config import Config  # noqa: E402

from alembic import command  # noqa: E402
from app.db.base import Base  # noqa: E402
from app.db.session import dispose_engine, get_engine  # noqa: E402
from app.main import create_app  # noqa: E402


@pytest_asyncio.fixture(scope="session", autouse=True)
async def _database() -> AsyncIterator[None]:
    conn = await asyncpg.connect(BASE_URL)
    try:
        exists = await conn.fetchval("SELECT 1 FROM pg_database WHERE datname=$1", TEST_DB)
        if not exists:
            await conn.execute(f'CREATE DATABASE "{TEST_DB}"')
    finally:
        await conn.close()
    await asyncio.to_thread(command.upgrade, Config("alembic.ini"), "head")
    yield
    await dispose_engine()


@pytest_asyncio.fixture(autouse=True)
async def _clean_tables() -> AsyncIterator[None]:
    yield
    tables = ", ".join(f'"{t.name}"' for t in Base.metadata.sorted_tables)
    if tables:
        async with get_engine().begin() as conn:
            await conn.execute(text(f"TRUNCATE {tables} RESTART IDENTITY CASCADE"))


@pytest_asyncio.fixture
async def client() -> AsyncIterator[AsyncClient]:
    app = create_app()
    async with AsyncClient(
        transport=ASGITransport(app=app),
        base_url="http://localhost:8000",
        headers={"Origin": "http://localhost:3000"},
    ) as c:
        yield c
