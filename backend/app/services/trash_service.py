from datetime import UTC, datetime, timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import get_settings
from app.core.errors import AppError
from app.core.permissions import get_owned
from app.models.user import User
from app.models.video import Video


def _now() -> datetime:
    return datetime.now(UTC)


def move_to_trash(db: Session, user: User, video_id: str) -> None:
    video = get_owned(db, Video, user, video_id)
    now = _now()
    video.deleted_at = now
    video.purge_after = now + timedelta(days=get_settings().trash_retention_days)
    db.commit()


def list_deleted(db: Session, user: User) -> dict:
    rows = db.scalars(
        select(Video)
        .where(Video.user_id == user.id, Video.deleted_at.is_not(None))
        .order_by(Video.deleted_at.desc())
    ).all()
    items = []
    for video in rows:
        if video.deleted_at is None:
            raise RuntimeError("Trash query returned a video without a deletion timestamp")
        items.append({
            "video_id": video.public_id,
            "title": video.title,
            "size_bytes": video.size_bytes,
            "deleted_at": video.deleted_at.isoformat(),
            "purge_after": video.purge_after.isoformat() if video.purge_after else None,
        })
    return {"items": items}


def queue_empty(db: Session, user: User) -> dict:
    now = _now()
    rows = db.scalars(
        select(Video).where(Video.user_id == user.id, Video.deleted_at.is_not(None))
    ).all()
    for video in rows:
        video.purge_after = now            # the nightly job picks these up too
    db.commit()

    from workers.celery_app import celery_app
    celery_app.send_task("workers.trash_purge.purge_user_trash", args=[str(user.id)])
    return {"queued": len(rows)}


def restore(db: Session, user: User, video_id: str) -> dict:
    video = get_owned(db, Video, user, video_id, include_deleted=True)
    if video.deleted_at is None:
        raise AppError("Video is not in the trash")
    video.deleted_at = None
    video.purge_after = None
    db.commit()
    return {"video_id": video.public_id, "restored": True}


def queue_purge(db: Session, user: User, video_id: str) -> dict:
    video = get_owned(db, Video, user, video_id, include_deleted=True)
    if video.deleted_at is None:
        raise AppError("Move the video to the trash before deleting it permanently")
    video.purge_after = _now()
    db.commit()

    from workers.celery_app import celery_app
    celery_app.send_task("workers.trash_purge.purge_video", args=[str(video.id)])
    return {"video_id": video.public_id, "queued": True}
