import logging

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

log = logging.getLogger(__name__)


class AppError(Exception):
    """Base for errors that are safe to show to the client."""

    status_code: int = 400
    code: str = "bad_request"

    def __init__(self, message: str = "Bad request", *, details: dict | None = None):
        super().__init__(message)
        self.message = message
        self.details = details


class Unauthorized(AppError):
    status_code = 401
    code = "unauthorized"

    def __init__(self, message: str = "Not authenticated", *, details: dict | None = None):
        super().__init__(message, details=details)


class Forbidden(AppError):
    status_code = 403
    code = "forbidden"

    def __init__(self, message: str = "Forbidden", *, details: dict | None = None):
        super().__init__(message, details=details)


class NotFound(AppError):
    status_code = 404
    code = "not_found"

    def __init__(self, message: str = "Not found", *, details: dict | None = None):
        super().__init__(message, details=details)


class Conflict(AppError):
    status_code = 409
    code = "conflict"

    def __init__(self, message: str = "Conflict", *, details: dict | None = None):
        super().__init__(message, details=details)


class UnprocessableMedia(AppError):
    """The file was accepted but cannot be processed (bad container, no video track)."""

    status_code = 422
    code = "unprocessable_media"

    def __init__(self, message: str = "The file could not be processed", *, details: dict | None = None):
        super().__init__(message, details=details)


class QuotaExceeded(AppError):
    status_code = 413
    code = "quota_exceeded"

    def __init__(self, message: str = "Storage quota exceeded", *, details: dict | None = None):
        super().__init__(message, details=details)


class UnsupportedMediaType(AppError):
    status_code = 415
    code = "unsupported_media_type"

    def __init__(self, message: str = "File type not allowed", *, details: dict | None = None):
        super().__init__(message, details=details)


def _envelope(code: str, message: str, details=None) -> dict:
    return {"error": {"code": code, "message": message, "details": details}}


def _status_code_name(status_code: int) -> str:
    return {
        400: "bad_request",
        401: "unauthorized",
        403: "forbidden",
        404: "not_found",
        405: "method_not_allowed",
        409: "conflict",
        413: "payload_too_large",
        415: "unsupported_media_type",
        422: "validation_error",
        429: "rate_limited",
    }.get(status_code, "http_error")


def register_error_handlers(app: FastAPI) -> None:
    @app.exception_handler(AppError)
    async def app_error_handler(_: Request, exc: AppError) -> JSONResponse:
        return JSONResponse(
            status_code=exc.status_code,
            content=_envelope(exc.code, exc.message, exc.details),
        )

    @app.exception_handler(StarletteHTTPException)
    async def http_error_handler(_: Request, exc: StarletteHTTPException) -> JSONResponse:
        return JSONResponse(
            status_code=exc.status_code,
            content=_envelope(_status_code_name(exc.status_code), str(exc.detail)),
            headers=getattr(exc, "headers", None),
        )

    @app.exception_handler(RequestValidationError)
    async def validation_error_handler(_: Request, exc: RequestValidationError) -> JSONResponse:
        # Pydantic error entries include the rejected input. Drop it, so a bad
        # login body does not echo the password back in the response.
        errors = [
            {"loc": err.get("loc"), "msg": err.get("msg"), "type": err.get("type")}
            for err in exc.errors()
        ]
        return JSONResponse(
            status_code=422,
            content=_envelope("validation_error", "Request validation failed", {"errors": errors}),
        )

    @app.exception_handler(Exception)
    async def unhandled_error_handler(_: Request, exc: Exception) -> JSONResponse:
        # Log the full traceback server-side. The client gets no internals.
        log.exception("Unhandled error", exc_info=exc)
        return JSONResponse(
            status_code=500,
            content=_envelope("internal_error", "Something went wrong"),
        )
