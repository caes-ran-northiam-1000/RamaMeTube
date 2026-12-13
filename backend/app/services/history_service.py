import calendar
from datetime import UTC, datetime
from uuid import UUID

from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.core.errors import NotFound
from app.models.search_history import SearchHistory
from app.models.user import User
from app.models.video import Video
from app.models.watch_state import WatchState
from app.schemas.video import VideoOut

RETENTION_OPTIONS = (3, 18, 36)


def _preferences(user: User) -> dict:
    return user.preferences if isinstance(user.preferences, dict) else {}


def _retention_cutoff(months: int) -> datetime:
    now = datetime.now(UTC)
    month_index = now.month - months
    year = now.year + (month_index - 1) // 12
    month = (month_index - 1) % 12 + 1
    day = min(now.day, calendar.monthrange(year, month)[1])
    return now.replace(year=year, month=month, day=day)


def _expire_old_entries(db: Session, user: User) -> None:
    months = _preferences(user).get("history_retention_months")
    if months not in RETENTION_OPTIONS:
        return
    cutoff = _retention_cutoff(months)
    db.execute(
        delete(WatchState).where(
            WatchState.user_id == user.id,
            WatchState.last_watched_at < cutoff,
        )
    )
    db.execute(
        delete(SearchHistory).where(
            SearchHistory.user_id == user.id,
            SearchHistory.created_at < cutoff,
        )
    )


def get_settings(db: Session, user: User) -> dict:
    prefs = _preferences(user)
    return {
        "watch_paused": bool(prefs.get("watch_history_paused", False)),
        "search_paused": bool(prefs.get("search_history_paused", False)),
        "retention_months": prefs.get("history_retention_months"),
    }


def update_settings(db: Session, user: User, changes: dict) -> dict:
    prefs = dict(_preferences(user))
    mapping = {
        "watch_paused": "watch_history_paused",
        "search_paused": "search_history_paused",
        "retention_months": "history_retention_months",
    }
    for key, value in changes.items():
        prefs[mapping[key]] = value
    user.preferences = prefs
    _expire_old_entries(db, user)
    db.commit()
    return get_settings(db, user)


def list_watch_history(db: Session, user: User, query: str | None = None) -> dict:
    _expire_old_entries(db, user)
    stmt = (
        select(WatchState, Video)
        .join(Video, Video.id == WatchState.video_id)
        .where(
            WatchState.user_id == user.id,
            Video.user_id == user.id,
            Video.deleted_at.is_(None),
        )
    )
    term = query.strip() if query else ""
    if term:
        stmt = stmt.where(Video.title.icontains(term, autoescape=True))
    rows = db.execute(stmt.order_by(WatchState.last_watched_at.desc())).all()
    db.commit()
    return {
        "items": [
            {
                **VideoOut.model_validate(video).model_dump(mode="json"),
                "position_seconds": float(state.position_seconds),
                "watch_percent": float(state.percent),
                "completed": state.completed,
                "last_watched_at": state.last_watched_at.isoformat(),
            }
            for state, video in rows
        ]
    }


def remove_watch_history(db: Session, user: User, video_id: str | None = None) -> None:
    stmt = delete(WatchState).where(WatchState.user_id == user.id)
    if video_id is not None:
        video = db.scalar(
            select(Video).where(
                Video.user_id == user.id,
                Video.public_id == video_id,
            )
        )
        if video is None:
            raise NotFound("Video not found")
        stmt = stmt.where(WatchState.video_id == video.id)
    db.execute(stmt)
    db.commit()


def record_search(db: Session, user: User, query: str) -> None:
    query = query.strip()
    if not query or _preferences(user).get("search_history_paused", False):
        return
    _expire_old_entries(db, user)
    db.add(SearchHistory(user_id=user.id, query=query[:200]))
    db.commit()


def list_search_history(db: Session, user: User) -> dict:
    _expire_old_entries(db, user)
    rows = db.scalars(
        select(SearchHistory)
        .where(SearchHistory.user_id == user.id)
        .order_by(SearchHistory.created_at.desc())
        .limit(500)
    ).all()
    db.commit()
    return {
        "items": [
            {
                "id": str(row.id),
                "query": row.query,
                "created_at": row.created_at.isoformat(),
            }
            for row in rows
        ]
    }


def remove_search_history(db: Session, user: User, history_id: UUID | None = None) -> None:
    stmt = delete(SearchHistory).where(SearchHistory.user_id == user.id)
    if history_id is not None:
        stmt = stmt.where(SearchHistory.id == history_id)
    db.execute(stmt)
    db.commit()
