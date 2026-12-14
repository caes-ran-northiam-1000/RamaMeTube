from datetime import UTC, datetime, timedelta

from sqlalchemy import delete as sql_delete
from sqlalchemy import func, insert, select
from sqlalchemy.orm import Session

from app.core.errors import AppError, Conflict, NotFound
from app.core.permissions import get_owned_by_id
from app.models.collection import Collection, CollectionKind, collection_videos
from app.models.tag import Tag, video_tags
from app.models.user import User
from app.models.video import Video, VideoStatus
from app.models.watch_state import WatchState
from app.schemas.video import VideoOut

# Smart-collection rule names and their expected types. See database-schema.md.
RULES = {
    "unwatched": "bool",
    "favorite": "bool",
    "min_duration_seconds": "nonneg_int",
    "added_within_days": "nonneg_int",
    "tag": "str",
    "folder_prefix": "str",
}
MAX_COLLECTION_VIDEOS = 5000


def _now() -> datetime:
    return datetime.now(UTC)


def _validate_rules(rules) -> dict:
    if not isinstance(rules, dict) or not rules:
        raise AppError("Smart collections need at least one rule")
    unknown = set(rules) - set(RULES)
    if unknown:
        raise AppError(f"Unknown rule(s): {', '.join(sorted(unknown))}")
    for key, value in rules.items():
        kind = RULES[key]
        if kind == "bool":
            ok = isinstance(value, bool)
        elif kind == "nonneg_int":
            ok = isinstance(value, int) and not isinstance(value, bool) and value >= 0
        else:  # str
            ok = isinstance(value, str) and value.strip() != ""
        if not ok:
            raise AppError(f"Rule '{key}' has the wrong type")
    return rules


def _smart_stmt(user: User, rules: dict | None):
    """Translate a smart collection's rules into one query. Rules combine with AND."""
    if rules is None:
        raise AppError("Smart collection rules are missing")
    stmt = select(Video).where(
        Video.user_id == user.id,
        Video.deleted_at.is_(None),
        Video.status == VideoStatus.ready,
    )
    if rules.get("unwatched"):
        finished = select(WatchState.video_id).where(
            WatchState.user_id == user.id, WatchState.completed.is_(True)
        )
        stmt = stmt.where(Video.id.not_in(finished))
    if "favorite" in rules:
        stmt = stmt.where(Video.is_favorite.is_(rules["favorite"]))
    if "min_duration_seconds" in rules:
        stmt = stmt.where(Video.duration_seconds >= rules["min_duration_seconds"])
    if "added_within_days" in rules:
        cutoff = _now() - timedelta(days=rules["added_within_days"])
        stmt = stmt.where(Video.created_at >= cutoff)
    if "folder_prefix" in rules:
        stmt = stmt.where(Video.folder_path.startswith(rules["folder_prefix"], autoescape=True))
    if "tag" in rules:
        tagged = (
            select(video_tags.c.video_id)
            .join(Tag, Tag.id == video_tags.c.tag_id)
            .where(Tag.user_id == user.id, Tag.name == rules["tag"])
        )
        stmt = stmt.where(Video.id.in_(tagged))
    return stmt.order_by(Video.created_at.desc())


def _video_count(db: Session, user: User, c: Collection) -> int:
    if c.kind == CollectionKind.smart:
        return len(db.scalars(_smart_stmt(user, c.rules)).all())
    return db.scalar(
        select(func.count())
        .select_from(collection_videos)
        .join(Video, Video.id == collection_videos.c.video_id)
        .where(
            collection_videos.c.collection_id == c.id,
            Video.user_id == user.id,
            Video.deleted_at.is_(None),
        )
    ) or 0


def _summary(db: Session, user: User, c: Collection) -> dict:
    return {
        "id": str(c.id),
        "name": c.name,
        "description": c.description,
        "sort_mode": c.sort_mode,
        "kind": c.kind.value,
        "rules": c.rules,
        "sort_order": c.sort_order,
        "updated_at": c.updated_at.isoformat(),
        "video_count": _video_count(db, user, c),
    }


def _owned(db: Session, user: User, collection_id: str) -> Collection:
    return get_owned_by_id(db, Collection, user, collection_id)


def _resolve_videos(
    db: Session,
    user: User,
    public_ids: list[str],
    *,
    required: bool = True,
) -> list[Video]:
    rows = db.scalars(
        select(Video).where(
            Video.user_id == user.id,
            Video.deleted_at.is_(None),
            Video.public_id.in_(public_ids),
        )
    ).all()
    by_public_id = {v.public_id: v for v in rows}
    if required:
        missing = [p for p in public_ids if p not in by_public_id]
        if missing:
            raise NotFound("Some videos were not found", details={"missing": missing})
    return [by_public_id[p] for p in public_ids if p in by_public_id]


def list_for_user(db: Session, user: User) -> dict:
    rows = db.scalars(
        select(Collection)
        .where(Collection.user_id == user.id)
        .order_by(Collection.sort_order, Collection.name)
    ).all()
    return {"items": [_summary(db, user, c) for c in rows]}


def create(
    db: Session,
    user: User,
    name: str,
    kind: str,
    rules: dict | None,
    description: str = "",
    sort_mode: str = "manual",
) -> dict:
    name = name.strip()
    if not name:
        raise AppError("Name cannot be empty")

    taken = db.scalar(
        select(Collection.id).where(Collection.user_id == user.id, Collection.name == name)
    )
    if taken is not None:
        raise Conflict("A collection with that name already exists")

    if kind == "smart":
        rules = _validate_rules(rules or {})
    elif rules is not None:
        raise AppError("Manual collections do not take rules")

    next_order = db.scalar(
        select(func.coalesce(func.max(Collection.sort_order), -1) + 1).where(
            Collection.user_id == user.id
        )
    )
    collection = Collection(
        user_id=user.id,
        name=name,
        description=description.strip(),
        sort_mode=sort_mode,
        kind=CollectionKind(kind),
        rules=rules,
        sort_order=next_order,
    )
    db.add(collection)
    db.commit()
    db.refresh(collection)
    return _summary(db, user, collection)


def get_with_videos(db: Session, user: User, collection_id: str) -> dict:
    c = _owned(db, user, collection_id)
    if c.kind == CollectionKind.smart:
        videos = db.scalars(_smart_stmt(user, c.rules)).all()
    else:
        videos = db.scalars(
            select(Video)
            .join(collection_videos, collection_videos.c.video_id == Video.id)
            .where(
                collection_videos.c.collection_id == c.id,
                Video.user_id == user.id,
                Video.deleted_at.is_(None),
            )
            .order_by(collection_videos.c.position)
        ).all()
    return {
        **_summary(db, user, c),
        "videos": [VideoOut.model_validate(v).model_dump(mode="json") for v in videos],
    }


def update(db: Session, user: User, collection_id: str, data: dict) -> dict:
    c = _owned(db, user, collection_id)

    if data.get("name") is not None:
        new_name = data["name"].strip()
        if not new_name:
            raise AppError("Name cannot be empty")
        clash = db.scalar(
            select(Collection.id).where(
                Collection.user_id == user.id,
                Collection.name == new_name,
                Collection.id != c.id,
            )
        )
        if clash is not None:
            raise Conflict("A collection with that name already exists")
        c.name = new_name

    if data.get("rules") is not None:
        if c.kind != CollectionKind.smart:
            raise AppError("Only smart collections have rules")
        c.rules = _validate_rules(data["rules"])

    if data.get("description") is not None:
        c.description = data["description"].strip()
    if data.get("sort_mode") is not None:
        c.sort_mode = data["sort_mode"]
    if data.get("sort_order") is not None:
        c.sort_order = data["sort_order"]

    c.updated_at = _now()
    db.commit()
    return _summary(db, user, c)


def delete(db: Session, user: User, collection_id: str) -> None:
    # Deleting a collection removes membership rows only (ON DELETE CASCADE). Videos are untouched.
    c = _owned(db, user, collection_id)
    db.delete(c)
    db.commit()


def set_members(
    db: Session,
    user: User,
    collection_id: str,
    video_ids: list[str],
    *,
    add: list[str],
    remove: list[str],
) -> dict:
    """Manual collections only.

    - A non-empty `video_ids` replaces the membership with exactly that ordered list.
    - Otherwise `add` and `remove` are applied. To empty a collection, send every id in `remove`.
    """
    c = _owned(db, user, collection_id)
    if c.kind != CollectionKind.manual:
        raise AppError("Smart collections are defined by rules, not by members")

    if video_ids:
        ordered = list(dict.fromkeys(video_ids))
        if len(ordered) > MAX_COLLECTION_VIDEOS:
            raise AppError(f"Playlists can contain at most {MAX_COLLECTION_VIDEOS} videos")
        targets = _resolve_videos(db, user, ordered)
        db.execute(sql_delete(collection_videos).where(collection_videos.c.collection_id == c.id))
        for position, video in enumerate(targets):
            db.execute(
                insert(collection_videos).values(
                    collection_id=c.id, video_id=video.id, position=position
                )
            )
    else:
        if add:
            present = set(
                db.scalars(
                    select(collection_videos.c.video_id).where(
                        collection_videos.c.collection_id == c.id
                    )
                ).all()
            )
            new_videos = [
                v
                for v in _resolve_videos(db, user, list(dict.fromkeys(add)))
                if v.id not in present
            ]
            if len(present) + len(new_videos) > MAX_COLLECTION_VIDEOS:
                raise AppError(f"Playlists can contain at most {MAX_COLLECTION_VIDEOS} videos")
            if c.sort_mode == "newest" and new_videos:
                db.execute(
                    collection_videos.update()
                    .where(collection_videos.c.collection_id == c.id)
                    .values(position=collection_videos.c.position + len(new_videos))
                )
                start = 0
            else:
                last_position = db.scalar(
                    select(func.coalesce(func.max(collection_videos.c.position), -1)).where(
                        collection_videos.c.collection_id == c.id
                    )
                )
                start = (last_position if last_position is not None else -1) + 1
            for offset, video in enumerate(new_videos):
                db.execute(
                    insert(collection_videos).values(
                        collection_id=c.id, video_id=video.id, position=start + offset
                    )
                )
        if remove:
            to_remove = [v.id for v in _resolve_videos(db, user, remove, required=False)]
            if to_remove:
                db.execute(
                    sql_delete(collection_videos).where(
                        collection_videos.c.collection_id == c.id,
                        collection_videos.c.video_id.in_(to_remove),
                    )
                )

    c.updated_at = _now()
    db.commit()
    return _summary(db, user, c)
