import subprocess
import tempfile
from datetime import UTC, datetime
from decimal import Decimal
from pathlib import Path

from sqlalchemy import delete, func, insert, select, tuple_
from sqlalchemy.orm import Session

from app.config import get_settings
from app.core.errors import AppError
from app.core.permissions import get_owned
from app.models.tag import Tag, video_tags
from app.models.user import User
from app.models.video import Video, VideoRendition, VideoStatus
from app.models.watch_state import WatchState
from app.schemas.video import RenditionOut, VideoDetailOut, VideoListOut, VideoOut
from app.storage import paths
from app.storage.base import get_storage

COMPLETE_AT_PERCENT = 95


def _now() -> datetime:
    return datetime.now(UTC)


def _parse_cursor(cursor: str | None):
    if not cursor:
        return None
    try:
        created, public_id = cursor.split("|", 1)
        return datetime.fromisoformat(created), public_id
    except ValueError as exc:
        raise AppError("Invalid cursor") from exc


def _sync_tags(db: Session, user: User, video: Video, names: list[str]) -> None:
    db.execute(delete(video_tags).where(video_tags.c.video_id == video.id))
    for raw in {n.strip() for n in names if n and n.strip()}:
        tag = db.scalar(select(Tag).where(Tag.user_id == user.id, Tag.name == raw))
        if tag is None:
            tag = Tag(user_id=user.id, name=raw[:64])
            db.add(tag)
            db.flush()
        db.execute(insert(video_tags).values(video_id=video.id, tag_id=tag.id))


def _detail(db: Session, user: User, video: Video) -> dict:
    renditions = db.scalars(
        select(VideoRendition)
        .where(VideoRendition.video_id == video.id)
        .order_by(VideoRendition.height)
    ).all()
    tags = list(
        db.scalars(
            select(Tag.name)
            .join(video_tags, video_tags.c.tag_id == Tag.id)
            .where(video_tags.c.video_id == video.id, Tag.user_id == user.id)
            .order_by(Tag.name)
        ).all()
    )
    resume = db.scalar(
        select(WatchState.position_seconds).where(
            WatchState.user_id == user.id, WatchState.video_id == video.id
        )
    )
    summary = VideoOut.model_validate(video).model_dump()
    return VideoDetailOut(
        **summary,
        description=video.description,
        original_filename=video.original_filename,
        error_message=video.error_message,
        codec=video.codec,
        fps=video.fps,
        recorded_at=video.recorded_at,
        renditions=[RenditionOut.model_validate(r) for r in renditions],
        tags=tags,
        watch_position_seconds=resume,
    ).model_dump(mode="json")


def list_videos(
    db: Session,
    user: User,
    *,
    mode: str,
    folder: str | None,
    limit: int,
    cursor: str | None,
) -> dict:
    stmt = select(Video).where(Video.user_id == user.id, Video.deleted_at.is_(None))

    if mode == "favorites":
        stmt = stmt.where(Video.is_favorite.is_(True))
    elif mode == "watch_later":
        stmt = stmt.where(Video.watch_later.is_(True))
    elif mode == "unwatched":
        finished = select(WatchState.video_id).where(
            WatchState.user_id == user.id, WatchState.completed.is_(True)
        )
        stmt = stmt.where(Video.id.not_in(finished))

    if folder:
        stmt = stmt.where(Video.folder_path.startswith(folder, autoescape=True))

    after = _parse_cursor(cursor)
    if after is not None:
        stmt = stmt.where(tuple_(Video.created_at, Video.public_id) < tuple_(*after))

    rows = db.scalars(
        stmt.order_by(Video.created_at.desc(), Video.public_id.desc()).limit(limit + 1)
    ).all()
    page = rows[:limit]
    next_cursor = None
    if len(rows) > limit and page:
        last = page[-1]
        next_cursor = f"{last.created_at.isoformat()}|{last.public_id}"

    return VideoListOut(
        items=[VideoOut.model_validate(v) for v in page],
        next_cursor=next_cursor,
    ).model_dump(mode="json")


def get_video(db: Session, user: User, video_id: str) -> dict:
    return _detail(db, user, get_owned(db, Video, user, video_id))


def update_video(db: Session, user: User, video_id: str, data: dict) -> dict:
    video = get_owned(db, Video, user, video_id)

    if data.get("title") is not None:
        title = data["title"].strip()
        if not title:
            raise AppError("Title cannot be empty")
        video.title = title[:255]

    if data.get("folder_path") is not None:
        folder = data["folder_path"].strip()
        if not folder.startswith("/") or ".." in folder.split("/"):
            raise AppError("Folder must start with '/' and may not contain '..'")
        video.folder_path = folder.rstrip("/") or "/"

    if data.get("is_favorite") is not None:
        video.is_favorite = data["is_favorite"]

    if data.get("watch_later") is not None:
        video.watch_later = data["watch_later"]

    if data.get("tags") is not None:
        _sync_tags(db, user, video, data["tags"])

    video.updated_at = _now()
    db.commit()
    return _detail(db, user, video)


def save_progress(
    db: Session,
    user: User,
    video_id: str,
    position: float,
    duration: float | None,
) -> None:
    video = get_owned(db, Video, user, video_id)

    if user.preferences.get("watch_history_paused", False):
        return

    if duration and video.duration_seconds is None:
        video.duration_seconds = Decimal(str(round(duration, 3)))

    total = float(video.duration_seconds) if video.duration_seconds else 0.0
    pos = max(position, 0.0)
    if total:
        pos = min(pos, total)
    percent = round(100 * pos / total, 2) if total else 0.0

    state = db.get(WatchState, (user.id, video.id))
    if state is None:
        state = WatchState(user_id=user.id, video_id=video.id, play_count=1)
        db.add(state)

    state.position_seconds = Decimal(str(round(pos, 3)))
    state.percent = Decimal(str(percent))
    state.completed = percent >= COMPLETE_AT_PERCENT
    state.last_watched_at = _now()
    db.commit()


def requeue_processing(db: Session, user: User, video_id: str) -> dict:
    video = get_owned(db, Video, user, video_id)
    if video.status != VideoStatus.failed:
        raise AppError(f"Only failed videos can be retried (this one is {video.status.value})")

    settings = get_settings()
    storage = get_storage()
    for name in settings.transcode_profiles:
        storage.delete_prefix(paths.rendition_dir(user.public_id, video.public_id, name))
    storage.delete_object(paths.thumb_key(user.public_id, video.public_id))
    storage.delete_object(paths.preview_key(user.public_id, video.public_id))

    old_rendition_bytes = int(
        db.scalar(
            select(func.coalesce(func.sum(VideoRendition.size_bytes), 0)).where(
                VideoRendition.video_id == video.id
            )
        )
        or 0
    )
    db.execute(delete(VideoRendition).where(VideoRendition.video_id == video.id))
    if old_rendition_bytes:
        from app.services.quota_service import release_bytes

        release_bytes(db, user.id, old_rendition_bytes)
    video.status = VideoStatus.processing
    video.error_message = None
    video.updated_at = _now()
    db.commit()

    from workers.celery_app import celery_app

    celery_app.send_task("workers.transcode.process_video", args=[str(video.id)])
    return {"video_id": video.public_id, "status": VideoStatus.processing.value}


def tags_with_counts(db: Session, user: User) -> dict:
    rows = db.execute(
        select(Tag.name, func.count(Video.id))
        .join(video_tags, video_tags.c.tag_id == Tag.id)
        .join(Video, Video.id == video_tags.c.video_id)
        .where(Tag.user_id == user.id, Video.deleted_at.is_(None))
        .group_by(Tag.name)
        .order_by(Tag.name)
    ).all()
    return {"items": [{"name": name, "count": count} for name, count in rows]}


def capture_frame(db: Session, user: User, video_id: str, seconds: float) -> bytes:
    video = get_owned(db, Video, user, video_id)
    if video.status != VideoStatus.ready:
        raise AppError("Video is not ready yet")
    if seconds < 0 or (
        video.duration_seconds is not None and seconds > float(video.duration_seconds)
    ):
        raise AppError("That time is outside the video")

    ext = (
        video.original_filename.rsplit(".", 1)[-1].lower()
        if "." in video.original_filename
        else "mp4"
    )
    key = paths.original_key(user.public_id, video.public_id, ext)
    with tempfile.TemporaryDirectory(prefix="rmt-frame-") as tmp:
        source = Path(tmp) / f"source.{ext}"
        get_storage().get_file(key, source)
        proc = subprocess.run(
            [
                "ffmpeg", "-hide_banner", "-loglevel", "error", "-ss", f"{seconds:.3f}",
                "-i", str(source), "-frames:v", "1", "-f", "image2", "-c:v", "mjpeg", "pipe:1",
            ],
            capture_output=True,
            timeout=60,
            check=False,
        )
    if proc.returncode != 0 or not proc.stdout:
        raise AppError("Could not capture that frame")
    return proc.stdout



def bulk_update_videos(db: Session, user: User, video_ids: list[str], data: dict) -> dict:
    """Apply a bounded metadata update to a set of videos owned by one account."""
    ids = list(dict.fromkeys(video_ids))
    if not ids:
        raise AppError("Select at least one video")
    if len(ids) > 100:
        raise AppError("Bulk actions are limited to 100 videos")

    rows = db.scalars(
        select(Video).where(
            Video.user_id == user.id,
            Video.deleted_at.is_(None),
            Video.public_id.in_(ids),
        )
    ).all()
    by_id = {video.public_id: video for video in rows}
    missing = [video_id for video_id in ids if video_id not in by_id]
    if missing:
        from app.core.errors import NotFound
        raise NotFound("Some videos were not found", details={"missing": missing})

    folder = data.get("folder_path")
    if folder is not None:
        folder = folder.strip()
        if not folder.startswith("/") or ".." in folder.split("/"):
            raise AppError("Folder must start with '/' and may not contain '..'")
        folder = folder.rstrip("/") or "/"

    tags = data.get("tags")
    if tags is not None and (len(tags) > 30 or any(len(tag) > 64 for tag in tags)):
        raise AppError("Use at most 30 tags, each no longer than 64 characters")

    for video in rows:
        if folder is not None:
            video.folder_path = folder
        if data.get("is_favorite") is not None:
            video.is_favorite = data["is_favorite"]
        if data.get("watch_later") is not None:
            video.watch_later = data["watch_later"]
        if tags is not None:
            _sync_tags(db, user, video, tags)
        video.updated_at = _now()

    db.commit()
    return {"updated": len(rows), "video_ids": ids}
