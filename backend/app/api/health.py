import mimetypes

from fastapi import APIRouter, HTTPException, Response
from fastapi.responses import FileResponse
from prometheus_client import CONTENT_TYPE_LATEST, generate_latest
from sqlalchemy import text

from app.config import get_settings
from app.db.session import engine
from app.storage.local_storage import LocalStorage
from app.storage.base import get_storage

router = APIRouter(tags=["Health"])


@router.get("/health")
def health() -> dict[str, str]:
    """Liveness only. A database outage should not restart the API."""
    return {"status": "ok"}


@router.get("/health/ready", include_in_schema=False)
def ready() -> dict[str, str]:
    """Readiness: returns 503 when the database cannot be reached."""
    try:
        with engine.connect() as conn:
            conn.execute(text("SELECT 1"))
    except Exception as exc:  # noqa: BLE001 - any failure means not ready
        raise HTTPException(status_code=503, detail="database unavailable") from exc
    return {"status": "ready"}


@router.get("/metrics", include_in_schema=False)
def metrics() -> Response:
    return Response(generate_latest(), media_type=CONTENT_TYPE_LATEST)


@router.get("/files/{key:path}", include_in_schema=False)
def local_file(key: str, expires: int, sig: str):
    """Serve a signed object only when the explicit local-storage adapter is enabled."""
    if get_settings().storage_backend != "local":
        raise HTTPException(status_code=404, detail="Not found")
    storage = get_storage()
    if not isinstance(storage, LocalStorage) or not storage.verify(key, expires, sig):
        raise HTTPException(status_code=403, detail="Invalid or expired media link")
    try:
        path = storage.local_path(key)
    except ValueError as exc:
        raise HTTPException(status_code=404, detail="Not found") from exc
    if not path.is_file():
        raise HTTPException(status_code=404, detail="Not found")
    content_type = mimetypes.guess_type(path.name)[0] or "application/octet-stream"
    return FileResponse(path, media_type=content_type, headers={"Cache-Control": "private, no-store"})
