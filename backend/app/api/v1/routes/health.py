from fastapi import APIRouter
from sqlalchemy import text

from app.api.deps import DbSession
from app.core.errors import AppError

router = APIRouter(tags=["health"])


@router.get("/health")
async def health() -> dict[str, str]:
    return {"status": "ok"}


@router.get("/health/ready")
async def ready(db: DbSession) -> dict[str, str]:
    try:
        await db.execute(text("SELECT 1"))
    except Exception as exc:
        raise AppError(503, "db_unavailable", "Database is not reachable.") from exc
    return {"status": "ready"}
