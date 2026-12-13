import logging
import os
import uuid
from datetime import datetime, timezone

from sqlalchemy import func, select, update
from sqlalchemy.orm import Session

from app.config import get_settings
from app.db.session import SessionLocal
from app.models.artefact import Artefact
from app.models.upload_session import UploadSession, UploadStatus
from app.models.user import User
from app.models.video import Video, VideoRendition
from app.storage import paths
from app.storage.base import get_storage
from workers.celery_app import celery_app

log = logging.getLogger(__name__)


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _purge_video(db: Session, video: Video) -> None:
    owner = db.get(User, video.user_id)
    storage = get_storage()

    rendition_bytes = db.scalar(
        select(func.coalesce(func.sum(VideoRendition.size_bytes), 0)).where(
            VideoRendition.video_id == video.id
        )
    )

    # Photo cards live outside the video prefix, so delete their images one by one.
    image_keys = db.scalars(
        select(Artefact.image_key).where(Artefact.video_id == video.id, Artefact.image_key.is_not(None))
    ).all()
    for key in image_keys:
        storage.delete_object(key)

    storage.delete_prefix(paths.video_prefix(owner.public_id, video.public_id))

    freed = int(video.size_bytes) + int(rendition_bytes)
    db.execute(
        update(User)
        .where(User.id == owner.id)
        .values(used_bytes=func.greatest(User.used_bytes - freed, 0))
    )
    # Rows for renditions, artefacts, tags, watch states, shares and transcripts
    # are removed by the ON DELETE CASCADE constraints in the schema.
    db.delete(video)
    db.commit()
    log.info("purged video %s (%d bytes)", video.public_id, freed)


def _purge_ids(video_ids: list[uuid.UUID]) -> int:
    count = 0
    with SessionLocal() as db:
        for vid in video_ids:
            video = db.get(Video, vid)
            if video is None or video.deleted_at is None:
                continue
            _purge_video(db, video)
            count += 1
    return count


@celery_app.task(name="workers.trash_purge.purge_video")
def purge_video(video_id: str) -> int:
    return _purge_ids([uuid.UUID(video_id)])


@celery_app.task(name="workers.trash_purge.purge_user_trash")
def purge_user_trash(user_id: str) -> int:
    with SessionLocal() as db:
        ids = db.scalars(
            select(Video.id).where(Video.user_id == uuid.UUID(user_id), Video.deleted_at.is_not(None))
        ).all()
    return _purge_ids(list(ids))


@celery_app.task(name="workers.trash_purge.purge_expired")
def purge_expired() -> int:
    with SessionLocal() as db:
        ids = db.scalars(
            select(Video.id).where(
                Video.deleted_at.is_not(None),
                Video.purge_after.is_not(None),
                Video.purge_after <= _now(),
            )
        ).all()
    return _purge_ids(list(ids))


@celery_app.task(name="workers.trash_purge.delete_renditions")
def delete_renditions(user_id: str, video_ids: list[str]) -> int:
    """Remove generated HLS files only. Rows and quota were already handled by the API."""
    storage = get_storage()
    profiles = get_settings().transcode_profiles
    removed = 0
    with SessionLocal() as db:
        for vid in video_ids:
            video = db.get(Video, uuid.UUID(vid))
            if video is None:
                continue
            owner = db.get(User, video.user_id)
            for name in profiles:
                removed += storage.delete_prefix(
                    paths.rendition_dir(owner.public_id, video.public_id, name)
                )
    return removed


@celery_app.task(name="workers.trash_purge.purge_account")
def purge_account(user_id: str) -> str:
    uid = uuid.UUID(user_id)
    with SessionLocal() as db:
        user = db.get(User, uid)
        if user is None:
            return "gone"
        if user.deleted_at is None:
            log.warning("purge_account called for an active user; refusing")
            return "refused"

        # Everything the user owns (videos, canvas images, exports) sits under one prefix.
        get_storage().delete_prefix(paths.user_prefix(user.public_id))

        # Rows: cascade from users removes every table that references the user.
        db.delete(user)
        db.commit()
    log.info("account %s purged", user_id)
    return "purged"


@celery_app.task(name="workers.trash_purge.expire_upload_sessions")
def expire_upload_sessions() -> int:
    expired = 0
    with SessionLocal() as db:
        sessions = db.scalars(
            select(UploadSession).where(
                UploadSession.status == UploadStatus.open,
                UploadSession.expires_at < _now(),
            )
        ).all()
        for session in sessions:
            session.status = UploadStatus.expired
            db.execute(
                update(User)
                .where(User.id == session.user_id)
                .values(used_bytes=func.greatest(User.used_bytes - session.size_bytes, 0))
            )
            if os.path.exists(session.tmp_path):
                os.remove(session.tmp_path)
            expired += 1
        db.commit()
    return expired
