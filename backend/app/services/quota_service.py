from sqlalchemy import delete, func, select, update
from sqlalchemy.orm import Session

from app.config import get_settings
from app.core.metrics import USER_QUOTA_USAGE
from app.models.user import User
from app.models.video import Video, VideoRendition


def usage(db: Session, user: User) -> dict:
    originals = db.scalar(
        select(func.coalesce(func.sum(Video.size_bytes), 0)).where(
            Video.user_id == user.id, Video.deleted_at.is_(None)
        )
    )
    transcodes = db.scalar(
        select(func.coalesce(func.sum(VideoRendition.size_bytes), 0))
        .join(Video, Video.id == VideoRendition.video_id)
        .where(Video.user_id == user.id, Video.deleted_at.is_(None))
    )
    originals_bytes = int(originals or 0)
    transcodes_bytes = int(transcodes or 0)
    used = user.used_bytes
    quota = user.quota_bytes
    USER_QUOTA_USAGE.labels(user_id=user.public_id).set(used / quota if quota else 0.0)
    return {
        "used_bytes": used,
        "quota_bytes": quota,
        "percent": round(100 * used / quota, 1) if quota else 0.0,
        "originals_bytes": originals_bytes,
        "transcodes_bytes": transcodes_bytes,
        "other_bytes": max(0, int(used) - originals_bytes - transcodes_bytes),
        "available_bytes": max(0, int(quota) - int(used)),
        "max_upload_bytes": get_settings().max_upload_bytes,
    }


def release_bytes(db: Session, user_id, nbytes: int) -> None:
    """Give quota back. Never drops used_bytes below zero."""
    db.execute(
        update(User)
        .where(User.id == user_id)
        .values(used_bytes=func.greatest(User.used_bytes - nbytes, 0))
    )


def queue_delete_transcodes(db: Session, user: User) -> dict:
    rows = db.execute(
        select(VideoRendition.video_id, VideoRendition.size_bytes)
        .join(Video, Video.id == VideoRendition.video_id)
        .where(Video.user_id == user.id)
    ).all()
    if not rows:
        return {"removed": 0, "freed_bytes": 0}

    freed = sum(size for _vid, size in rows)
    video_ids = list({str(vid) for vid, _ in rows})

    db.execute(
        delete(VideoRendition).where(
            VideoRendition.video_id.in_([vid for vid in {r[0] for r in rows}])
        )
    )
    release_bytes(db, user.id, freed)
    db.commit()

    # Object deletion is slow and can fail, so the worker does it.
    from workers.celery_app import celery_app

    celery_app.send_task(
        "workers.trash_purge.delete_renditions",
        args=[str(user.id), video_ids],
    )
    return {"removed": len(rows), "freed_bytes": int(freed)}
