import hashlib
import secrets

from sqlalchemy import and_, select
from sqlalchemy.orm import Session

from app.config import get_settings
from app.models.tag import Tag, video_tags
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

    rows = list(db.execute(stmt).all())

    if mode == "shuffle":
        shuffle_seed = seed if seed is not None else secrets.randbelow(2**31)
        seed = shuffle_seed
        rows.sort(key=lambda row: _shuffle_key(shuffle_seed, row[0].public_id))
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
            duration_seconds=(
                float(video.duration_seconds) if video.duration_seconds is not None else None
            ),
            is_favorite=video.is_favorite,
            watch_percent=float(percent) if percent is not None else None,
            thumb_url=stream_service.signed_thumb_url(
                db, user, video.public_id, already_owned=video
            ),
            thumb_path=f"/videos/{video.public_id}/thumb",
        )
        for video, percent, _completed in window
    ]

    return FeedPageOut(
        items=items,
        seed=seed,
        page=page,
        has_more=start + size < len(rows),
    ).model_dump(mode="json")


def recommendations(db: Session, user: User, limit: int = 12) -> dict:
    """Recommend unseen videos using the user's own watch and favourite signals.

    This deliberately uses deterministic, explainable signals instead of an external
    recommendation service. With no history or tags, it gracefully becomes a recent feed.
    """
    source_rows = db.execute(
        select(
            Tag.name,
            Video.is_favorite,
            WatchState.percent,
            WatchState.completed,
        )
        .join(video_tags, video_tags.c.video_id == Video.id)
        .join(Tag, and_(Tag.id == video_tags.c.tag_id, Tag.user_id == user.id))
        .outerjoin(
            WatchState,
            and_(WatchState.video_id == Video.id, WatchState.user_id == user.id),
        )
        .where(
            Video.user_id == user.id,
            Video.deleted_at.is_(None),
            Video.status == VideoStatus.ready,
            (Video.is_favorite.is_(True)) | (WatchState.video_id.is_not(None)),
        )
    ).all()

    affinity: dict[str, float] = {}
    for tag_name, favorite, percent, completed in source_rows:
        weight = 2.5 if favorite else 1.0
        if percent is not None:
            weight += min(float(percent), 100.0) / 200.0
        if completed:
            weight += 0.5
        affinity[tag_name.casefold()] = affinity.get(tag_name.casefold(), 0.0) + weight

    already_watched = select(WatchState.video_id).where(
        WatchState.user_id == user.id
    )
    candidates = db.execute(
        select(Video, Tag.name)
        .outerjoin(video_tags, video_tags.c.video_id == Video.id)
        .outerjoin(Tag, and_(Tag.id == video_tags.c.tag_id, Tag.user_id == user.id))
        .where(
            Video.user_id == user.id,
            Video.deleted_at.is_(None),
            Video.status == VideoStatus.ready,
            Video.id.not_in(already_watched),
        )
    ).all()

    grouped: dict[str, tuple[Video, set[str]]] = {}
    for video, tag_name in candidates:
        if video.public_id not in grouped:
            grouped[video.public_id] = (video, set())
        if tag_name:
            grouped[video.public_id][1].add(tag_name.casefold())

    scored = []
    for video, tags in grouped.values():
        score = sum(affinity.get(tag, 0.0) for tag in tags)
        scored.append((score, video.created_at, video))

    # Cold start and ties naturally favour newer additions. Do not expose why a video
    # ranked where it did; recommendations remain a lightweight discovery shelf.
    scored.sort(key=lambda row: (row[0], row[1]), reverse=True)
    selected = [row[2] for row in scored[:limit]]
    return {
        "cold_start": not affinity,
        "items": [
            {
                "video_id": video.public_id,
                "title": video.title,
                "duration_seconds": (
                    float(video.duration_seconds)
                    if video.duration_seconds is not None
                    else None
                ),
                "is_favorite": video.is_favorite,
                "watch_percent": None,
                "thumb_url": stream_service.signed_thumb_url(
                    db, user, video.public_id, already_owned=video
                ),
                "thumb_path": f"/videos/{video.public_id}/thumb",
            }
            for video in selected
        ],
    }
