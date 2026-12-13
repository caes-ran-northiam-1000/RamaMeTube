import hashlib
import math
import os
import uuid
from datetime import datetime, timedelta, timezone

from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.config import get_settings
from app.core.errors import AppError, Conflict, NotFound, QuotaExceeded, UnsupportedMediaType
from app.models.user import User
from app.models.upload_session import UploadSession, UploadStatus
from app.models.video import Video, VideoStatus
from app.storage import paths
from app.storage.base import get_storage

SCRATCH_ROOT = "/var/tmp/ramametube"          # matches the volume in docker-compose.yml
SESSION_TTL = timedelta(hours=24)              # database-schema.md: expired sessions deleted after 24 h


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _owned_session(db: Session, user: User, upload_id: str) -> UploadSession:
    try:
        sid = uuid.UUID(upload_id)
    except ValueError as exc:
        raise NotFound("Upload not found") from exc

    session = db.scalar(
        select(UploadSession)
        .where(UploadSession.id == sid, UploadSession.user_id == user.id)
        .with_for_update()
    )
    if session is None:
        raise NotFound("Upload not found")
    return session


def _release_quota(db: Session, user_id: uuid.UUID, nbytes: int) -> None:
    db.execute(
        update(User)
        .where(User.id == user_id)
        .values(used_bytes=func_greatest(User.used_bytes - nbytes))
    )


def func_greatest(expr):
    from sqlalchemy import func
    return func.greatest(expr, 0)


def init_upload(
    db: Session,
    user: User,
    filename: str,
    size_bytes: int,
    content_sha256: str | None,
) -> dict:
    settings = get_settings()

    ext = filename.rsplit(".", 1)[-1].lower() if "." in filename else ""
    if ext not in settings.allowed_video_extensions:
        raise UnsupportedMediaType(f"'.{ext}' files are not allowed")
    if size_bytes > settings.max_upload_bytes:
        raise QuotaExceeded(f"File is larger than {settings.max_upload_gb} GB")

    if content_sha256:
        duplicate = db.scalar(
            select(Video).where(
                Video.user_id == user.id,
                Video.content_hash == content_sha256,
                Video.deleted_at.is_(None),
            )
        )
        if duplicate is not None:
            return {"duplicate": True, "video_id": duplicate.public_id}

    # Atomic quota reservation: succeeds only if the new total fits (database-schema.md).
    reserved = db.execute(
        update(User)
        .where(User.id == user.id, User.used_bytes + size_bytes <= User.quota_bytes)
        .values(used_bytes=User.used_bytes + size_bytes)
        .returning(User.used_bytes)
    ).first()
    if reserved is None:
        db.rollback()
        raise QuotaExceeded("Not enough storage space for this file")

    chunk_size = settings.upload_chunk_bytes
    session_id = uuid.uuid4()
    tmp_path = os.path.join(SCRATCH_ROOT, str(session_id))
    os.makedirs(SCRATCH_ROOT, exist_ok=True)
    with open(tmp_path, "wb"):
        pass

    session = UploadSession(
        id=session_id,
        user_id=user.id,
        filename=filename[:255],
        content_type=None,
        size_bytes=size_bytes,
        chunk_size=chunk_size,
        total_chunks=max(1, math.ceil(size_bytes / chunk_size)),
        sha256=content_sha256,
        tmp_path=tmp_path,
        expires_at=_now() + SESSION_TTL,
    )
    db.add(session)
    db.commit()

    return {
        "upload_id": str(session.id),
        "chunk_size": session.chunk_size,
        "total_chunks": session.total_chunks,
        "expires_at": session.expires_at.isoformat(),
    }


def get_status(db: Session, user: User, upload_id: str) -> dict:
    session = _owned_session(db, user, upload_id)
    missing = sorted(set(range(session.total_chunks)) - set(session.received_chunks))
    return {
        "upload_id": str(session.id),
        "status": session.status.value,
        "total_chunks": session.total_chunks,
        "received_chunks": sorted(session.received_chunks),
        "missing_chunks": missing,
        "chunk_size": session.chunk_size,
    }


def _expected_chunk_length(session: UploadSession, index: int) -> int:
    start = index * session.chunk_size
    return min(session.chunk_size, session.size_bytes - start)


def store_chunk(
    db: Session,
    user: User,
    upload_id: str,
    index: int,
    data: bytes,
    chunk_sha256: str | None,
) -> None:
    session = _owned_session(db, user, upload_id)
    if session.status != UploadStatus.open:
        raise Conflict(f"Upload is {session.status.value}")
    if not 0 <= index < session.total_chunks:
        raise AppError("Chunk index out of range")
    if len(data) != _expected_chunk_length(session, index):
        raise AppError("Chunk has the wrong size")
    if chunk_sha256 and hashlib.sha256(data).hexdigest() != chunk_sha256:
        raise AppError("Chunk checksum does not match")
    if index in session.received_chunks:
        db.rollback()          # already stored: re-sending is a no-op
        return

    with open(session.tmp_path, "r+b") as handle:
        handle.seek(index * session.chunk_size)
        handle.write(data)

    session.received_chunks = [*session.received_chunks, index]
    session.expires_at = _now() + SESSION_TTL       # activity keeps the upload alive
    db.commit()


def abort(db: Session, user: User, upload_id: str) -> None:
    session = _owned_session(db, user, upload_id)
    if session.status != UploadStatus.open:
        raise Conflict(f"Upload is already {session.status.value}")

    session.status = UploadStatus.aborted
    _release_quota(db, user.id, session.size_bytes)
    if os.path.exists(session.tmp_path):
        os.remove(session.tmp_path)
    db.commit()


def finish(db: Session, user: User, upload_id: str) -> dict:
    session = _owned_session(db, user, upload_id)
    if session.status != UploadStatus.open:
        raise Conflict(f"Upload is {session.status.value}")

    missing = set(range(session.total_chunks)) - set(session.received_chunks)
    if missing:
        raise Conflict("Upload is incomplete", details={"missing_chunks": sorted(missing)})

    digest = hashlib.sha256()
    with open(session.tmp_path, "rb") as handle:
        for block in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(block)
    if session.sha256 and digest.hexdigest() != session.sha256:
        raise AppError("File checksum does not match")

    ext = session.filename.rsplit(".", 1)[-1].lower()
    stem = session.filename.rsplit(".", 1)[0] if "." in session.filename else session.filename

    video = Video(
        user_id=user.id,
        title=(session.title or stem)[:255],
        original_filename=session.filename,
        folder_path=session.folder_path,
        status=VideoStatus.processing,
        size_bytes=session.size_bytes,
        content_hash=digest.hexdigest(),
    )
    db.add(video)
    db.flush()                                   # assigns video.public_id

    key = paths.original_key(user.public_id, video.public_id, ext)
    get_storage().put_file(key, session.tmp_path, content_type=session.content_type)

    os.remove(session.tmp_path)
    session.status = UploadStatus.complete
    session.video_id = video.id
    db.commit()

    from workers.celery_app import celery_app
    celery_app.send_task("workers.transcode.process_video", args=[str(video.id)])

    return {"video_id": video.public_id, "status": VideoStatus.processing.value}
