"""In-memory rate limiting (per process). Production upgrade: slowapi + a Redis storage_uri."""

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
from slowapi import Limiter
from slowapi.errors import RateLimitExceeded
from slowapi.util import get_remote_address

from app.core.config import get_settings
from app.core.errors import error_body

limiter = Limiter(key_func=get_remote_address, enabled=get_settings().rate_limit_enabled)


def install_rate_limiting(app: FastAPI) -> None:
    app.state.limiter = limiter

    @app.exception_handler(RateLimitExceeded)
    async def _limited(_: Request, __: RateLimitExceeded) -> JSONResponse:
        return JSONResponse(
            error_body("rate_limited", "Too many requests. Please try again shortly."),
            status_code=429,
            headers={"Retry-After": "60"},
        )
