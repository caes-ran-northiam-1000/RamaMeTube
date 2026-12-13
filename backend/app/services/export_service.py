import uuid
from datetime import datetime, timedelta, timezone

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.errors import NotFound
from app.models.export_job import ExportJob, JobStatus
from app.models.user import User
from app.storage.base import get_storage

EXPORT_TTL = timedelta(days=7)           # database-schema.md: export files expire after 7 days
DOWNLOAD_TTL_SECONDS = 15 * 60           # the signed link itself is short-lived


def _now() -> datetime:
    return datetime.now(timezone.utc)


def start(db: Session, user: User) -> dict:
    # Re-use an unfinished job instead of starting a second one.
    active = db.scalar(
        select(ExportJob).where(
            ExportJob.user_id == user.id,
            ExportJob.status.in_([JobStatus.queued, JobStatus.running]),
        )
    )
    if active is not None:
        return _serialize(active, storage=get_storage())

    job = ExportJob(user_id=user.id, status=JobStatus.queued)
    db.add(job)
    db.commit()

    from workers.celery_app import celery_app
    celery_app.send_task("workers.backup.build_export", args=[str(job.id)])
    return _serialize(job, storage=get_storage())


def status(db: Session, user: User, job_id: str) -> dict:
    try:
        jid = uuid.UUID(job_id)
    except ValueError as exc:
        raise NotFound("Export not found") from exc
    job = db.scalar(select(ExportJob).where(ExportJob.id == jid, ExportJob.user_id == user.id))
    if job is None:
        raise NotFound("Export not found")

    if job.status == JobStatus.ready and job.expires_at and job.expires_at <= _now():
        job.status = JobStatus.expired
        db.commit()

    return _serialize(job, storage=get_storage())


def _serialize(job: ExportJob, storage) -> dict:
    download_url = None
    if job.status == JobStatus.ready and job.storage_key:
        download_url = storage.presigned_url(job.storage_key, DOWNLOAD_TTL_SECONDS)
    return {
        "id": str(job.id),
        "status": job.status,
        "size_bytes": job.size_bytes,
        "download_url": download_url,
        "expires_at": job.expires_at.isoformat() if job.expires_at else None,
    }
