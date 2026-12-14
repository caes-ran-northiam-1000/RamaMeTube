import os
from datetime import UTC, datetime
from pathlib import Path

from redis import Redis
from sqlalchemy import text

from app.config import get_settings
from app.db.session import engine
from app.storage.base import get_storage
from app.storage.local_storage import LocalStorage
from app.storage.s3_storage import S3Storage


def _check(status: str, detail: str) -> dict:
    return {"status": status, "detail": detail}


def snapshot() -> dict:
    """Return a status-only dependency snapshot; never return connection details."""
    settings = get_settings()
    checks = {
        "api": _check("ok", "The API responded to this request."),
        "database": _check("unavailable", "Database connectivity could not be verified."),
        "broker": _check("unavailable", "Task broker connectivity could not be verified."),
        "worker": _check("unavailable", "No background worker response was received."),
        "storage": _check("unavailable", "Media storage could not be verified."),
    }

    try:
        with engine.connect() as connection:
            connection.execute(text("SELECT 1"))
        checks["database"] = _check("ok", "Database connection is responding.")
    except Exception:  # noqa: BLE001 - status only; never expose infrastructure errors
        checks["database"] = _check("unavailable", "Database connectivity could not be verified.")

    broker_ready = False
    try:
        client = Redis.from_url(
            settings.celery_broker_url,
            socket_connect_timeout=0.5,
            socket_timeout=0.5,
        )
        try:
            broker_ready = bool(client.ping())
        finally:
            client.close()
        checks["broker"] = _check("ok", "Task broker connection is responding.")
    except Exception:  # noqa: BLE001
        checks["broker"] = _check("unavailable", "Task broker connectivity could not be verified.")

    if broker_ready:
        try:
            from workers.celery_app import celery_app
            replies = celery_app.control.ping(timeout=0.75)
            if replies:
                checks["worker"] = _check("ok", "At least one background worker responded.")
        except Exception:  # noqa: BLE001
            checks["worker"] = _check("unavailable", "No background worker response was received.")

    try:
        storage = get_storage()
        if isinstance(storage, LocalStorage):
            root = Path(settings.local_storage_root)
            available = root.is_dir() and os.access(root, os.W_OK)
            if available:
                checks["storage"] = _check("ok", "Local media folder is writable.")
        elif isinstance(storage, S3Storage):
            import boto3
            from botocore.config import Config

            client = boto3.client(
                "s3",
                endpoint_url=settings.s3_endpoint_url,
                aws_access_key_id=settings.s3_access_key,
                aws_secret_access_key=settings.s3_secret_key,
                region_name=settings.s3_region,
                config=Config(
                    connect_timeout=0.5,
                    read_timeout=0.5,
                    retries={"max_attempts": 1, "mode": "standard"},
                    s3={"addressing_style": "path"},
                ),
            )
            try:
                client.head_bucket(Bucket=settings.s3_bucket)
            finally:
                client.close()
            checks["storage"] = _check("ok", "Object storage bucket is reachable.")
    except Exception:  # noqa: BLE001
        checks["storage"] = _check("unavailable", "Media storage could not be verified.")

    healthy = all(value["status"] == "ok" for value in checks.values())
    return {
        "overall": "healthy" if healthy else "degraded",
        "checked_at": datetime.now(UTC).isoformat(),
        "storage_backend": settings.storage_backend,
        "checks": checks,
    }
