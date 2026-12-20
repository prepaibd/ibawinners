import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from app.api.v1.router import api_router
from app.core.config import get_settings
from app.core.csrf import install_csrf_check
from app.core.errors import install_exception_handlers
from app.core.logging import configure_logging
from app.core.ratelimit import install_rate_limiting
from app.db.session import dispose_engine

log = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncIterator[None]:
    yield
    await dispose_engine()


def create_app() -> FastAPI:
    settings = get_settings()
    settings.validate_production()
    configure_logging(settings.log_level)

    app = FastAPI(
        title="IBA Winners API",
        version="0.1.0",
        lifespan=lifespan,
        docs_url=None if settings.is_production else "/docs",
        redoc_url=None,
        openapi_url=None if settings.is_production else "/openapi.json",
    )
    install_csrf_check(app)  # added before CORS so CORS headers wrap its 403s
    app.add_middleware(
        CORSMiddleware,
        allow_origins=[settings.frontend_origin],
        allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["Content-Type", "Accept"],
    )
    install_exception_handlers(app)
    install_rate_limiting(app)
    app.include_router(api_router, prefix="/api/v1")

    if settings.media_root:
        media_dir = Path(settings.media_root) / "media"
        if media_dir.is_dir():
            app.mount("/media", StaticFiles(directory=media_dir), name="media")
        else:
            log.warning(
                "MEDIA_ROOT configured (%s) but %s does not exist", settings.media_root, media_dir
            )

    return app


app = create_app()
