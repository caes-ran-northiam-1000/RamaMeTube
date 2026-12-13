import hashlib
import secrets

from sqlalchemy import and_, select
from sqlalchemy.orm import Session

from app.config import get_settings
from app.models.user import User
from app.models.video import Video, VideoStatus
from app.models.watch_state import WatchState
from app.schemas.feed import FeedItemOut, FeedPageOut
from app.services import stream_service


def _shuffle_key(seed: int, public_id: str) -> str:
    # Each video gets a fixed pseudo-random sort key from (seed, id). The same seed always
    # produces the same order, so paging neither repeats nor skips, and nothing is cached.
    return hashlib.sha256(f"{seed}:{public_id}".encode()).hexdigest()


def page(
    db: Session,
    user: User,
    mode: str,
    seed: int | None,
    page: int,
) -> dict:
    size = get_settings().feed_page_size

    stmt = (
        select(Video, WatchState.percent, WatchState.completed)
        .outerjoin(
            WatchState,
            and_(WatchState.video_id == Video.id, WatchState.user_id == user.id),
        )
        .where(
            Video.user_id == user.id,
            Video.deleted_at.is_(None),
            Video.status == VideoStatus.ready,
        )
    )

    if mode == "favorites":
        stmt = stmt.where(Video.is_favorite.is_(True))
    elif mode == "unwatched":
        stmt = stmt.where((WatchState.completed.is_(None)) | (WatchState.completed.is_(False)))

    rows = db.execute(stmt).all()

    if mode == "shuffle":
        if seed is None:
            seed = secrets.randbelow(2**31)
        rows.sort(key=lambda row: _shuffle_key(seed, row[0].public_id))
    else:
        seed = None
        # Newest first for every non-shuffle mode.
        rows.sort(key=lambda row: row[0].created_at, reverse=True)

    start = (page - 1) * size
    window = rows[start : start + size]

    items = [
        FeedItemOut(
            video_id=video.public_id,
            title=video.title,
            duration_seconds=float(video.duration_seconds) if video.duration_seconds is not None else None,
            is_favorite=video.is_favorite,
            watch_percent=float(percent) if percent is not None else None,
            thumb_url=stream_service.signed_thumb_url(db, user, video.public_id, already_owned=video),
            thumb_path=f"/videos/{video.public_id}/thumb",
        ).model_dump(mode="json")
        for video, percent, _completed in window
    ]

    return FeedPageOut(
        items=items,
        seed=seed,
        page=page,
        has_more=start + size < len(rows),
    ).model_dump(mode="json")
