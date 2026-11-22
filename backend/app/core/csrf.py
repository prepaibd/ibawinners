"""CSRF defence for cookie auth: state-changing requests must come from FRONTEND_ORIGIN."""

from urllib.parse import urlsplit

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse

from app.core.config import get_settings
from app.core.errors import error_body

UNSAFE = {"POST", "PUT", "PATCH", "DELETE"}


def _origin_of(request: Request) -> str | None:
    origin = request.headers.get("origin")
    if origin:
        return origin
    referer = request.headers.get("referer")
    if referer:
        parts = urlsplit(referer)
        if parts.scheme and parts.netloc:
            return f"{parts.scheme}://{parts.netloc}"
    return None


def install_csrf_check(app: FastAPI) -> None:
    @app.middleware("http")
    async def _csrf(request: Request, call_next):
        if request.method in UNSAFE and _origin_of(request) != get_settings().frontend_origin:
            return JSONResponse(
                error_body("csrf_failed", "Request origin is not allowed."), status_code=403
            )
        return await call_next(request)
