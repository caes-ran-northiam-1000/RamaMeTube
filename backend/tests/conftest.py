import os
import tempfile
from decimal import Decimal

from sqlalchemy.engine import make_url

# Must run before anything imports app.config (its settings are cached on first use).
application_database_url = os.environ.get("DATABASE_URL")
test_database_url = os.environ.get("TEST_DATABASE_URL")
if test_database_url is None:
    if application_database_url:
        test_database_url = make_url(application_database_url).set(
            database="ramametube_test"
        ).render_as_string(hide_password=False)
    else:
        test_database_url = "postgresql+psycopg://ramametube:ramametube@localhost:5432/ramametube_test"
if application_database_url:
    application_database = make_url(application_database_url).database
    test_database = make_url(test_database_url).database
    if application_database == test_database:
        raise RuntimeError(
            "Tests refuse to run against the application database; "
            "configure TEST_DATABASE_URL separately"
        )
os.environ["DATABASE_URL"] = test_database_url

application_redis_url = os.environ.get("REDIS_URL")
test_redis_url = os.environ.get("TEST_REDIS_URL")
if test_redis_url is None:
    test_redis_url = (
        make_url(application_redis_url).set(database="9").render_as_string(hide_password=False)
        if application_redis_url
        else "redis://localhost:6379/9"
    )
os.environ["REDIS_URL"] = test_redis_url
os.environ["CELERY_BROKER_URL"] = test_redis_url
os.environ["CELERY_RESULT_BACKEND"] = test_redis_url
os.environ["JWT_SECRET"] = "test-jwt-secret-not-for-production-0123456789"  # noqa: S105
os.environ["SIGNED_URL_SECRET"] = "test-signed-url-secret-0123456789"  # noqa: S105
os.environ["ENVIRONMENT"] = "development"
os.environ["API_ROOT_PATH"] = ""
os.environ["STORAGE_BACKEND"] = "local"
os.environ["LOCAL_STORAGE_ROOT"] = tempfile.mkdtemp(prefix="rmt-test-storage-")
os.environ["UPLOAD_CHUNK_MB"] = "1"  # small chunks keep multi-chunk tests fast
os.environ["RATE_LIMIT_AUTH_PER_MINUTE"] = "100000"  # rate limiting has its own test suite
os.environ["ENABLE_VIRUS_SCAN"] = "false"
os.environ["ENABLE_TRANSCRIPTS"] = "false"

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy import select, text  # noqa: E402

from app.db.base import Base  # noqa: E402
from app.db.session import SessionLocal, engine  # noqa: E402
from app.main import app  # noqa: E402

# Register every model with Base.metadata so create_all sees all tables.
from app.models import (  # noqa: E402,F401
    artefact,
    audit_log,
    collection,
    device,
    export_job,
    search_history,
    share_link,
    tag,
    transcript,
    upload_session,
    user,
    video,
    watch_state,
)
from app.models.user import User  # noqa: E402
from app.models.video import Video, VideoStatus  # noqa: E402

PASSWORD = "a-long-test-password"  # noqa: S105


@pytest.fixture(scope="session", autouse=True)
def _schema():
    with engine.begin() as conn:
        for ext in ("citext", "pg_trgm", "pgcrypto"):
            conn.execute(text(f"CREATE EXTENSION IF NOT EXISTS {ext}"))
    Base.metadata.drop_all(engine)
    Base.metadata.create_all(engine)
    yield
    Base.metadata.drop_all(engine)


@pytest.fixture(autouse=True)
def _clean_tables():
    yield
    tables = ", ".join(f'"{t.name}"' for t in Base.metadata.sorted_tables)
    with engine.begin() as conn:
        conn.execute(text(f"TRUNCATE {tables} RESTART IDENTITY CASCADE"))


@pytest.fixture(autouse=True)
def _no_real_queue(monkeypatch):
    """Record Celery task names instead of sending them to Redis."""
    from workers.celery_app import celery_app

    sent: list[tuple[str, tuple]] = []

    def fake_send_task(name, args=None, **_kwargs):
        sent.append((name, tuple(args or ())))
        return None

    monkeypatch.setattr(celery_app, "send_task", fake_send_task)
    return sent


@pytest.fixture
def queued_tasks(_no_real_queue):
    return _no_real_queue


@pytest.fixture
def client():
    with TestClient(app) as test_client:
        yield test_client


@pytest.fixture
def make_user(client):
    """Register and log in through the API. Returns headers and identifiers."""

    def _make(email: str, password: str = PASSWORD) -> dict:
        r = client.post("/auth/register", json={"email": email, "password": password})
        assert r.status_code == 201, r.text
        r = client.post("/auth/login", json={"email": email, "password": password})
        assert r.status_code == 200, r.text
        tokens = r.json()
        headers = {"Authorization": f"Bearer {tokens['access_token']}"}
        me = client.get("/auth/me", headers=headers).json()
        return {
            "email": email,
            "headers": headers,
            "refresh_token": tokens["refresh_token"],
            "public_id": me["public_id"],
        }

    return _make


@pytest.fixture
def make_video():
    """Insert a video row directly. Returns its public id."""

    def _make(
        email: str,
        title: str = "Clip",
        status: VideoStatus = VideoStatus.ready,
        folder_path: str = "/",
        duration: str = "60",
    ) -> str:
        with SessionLocal() as db:
            owner = db.scalar(select(User).where(User.email == email))
            video = Video(
                user_id=owner.id,
                title=title,
                original_filename=f"{title}.mp4",
                status=status,
                size_bytes=1000,
                folder_path=folder_path,
                duration_seconds=Decimal(duration),
            )
            db.add(video)
            db.commit()
            db.refresh(video)
            return video.public_id

    return _make


@pytest.fixture
def user_row():
    """Look up the database row for an account by email."""

    def _get(email: str) -> User:
        with SessionLocal() as db:
            return db.scalar(select(User).where(User.email == email))

    return _get
