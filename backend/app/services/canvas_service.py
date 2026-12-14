import asyncio
import shutil
import subprocess
import tempfile
import uuid
from datetime import UTC, datetime
from pathlib import Path

from fastapi import UploadFile
from sqlalchemy import func, insert, select
from sqlalchemy.orm import Session

from app.config import get_settings
from app.core.errors import AppError, NotFound
from app.core.permissions import get_owned
from app.models.artefact import Artefact, ArtefactType
from app.models.tag import Tag, artefact_tags
from app.models.user import User
from app.models.video import Video
from app.schemas.canvas import ArtefactOut
from app.storage import paths
from app.storage.base import get_storage

MAX_IMAGE_BYTES = 10 * 1024 * 1024
ALLOWED_IMAGE_TYPES = {"image/jpeg", "image/png", "image/webp"}
KIND_TO_TYPE = {
    "note": ArtefactType.note,
    "memo": ArtefactType.memo,
    "journal": ArtefactType.journal,
    "checklist": ArtefactType.checklist,
    "photo_card": ArtefactType.photo_card,
}


def _now() -> datetime:
    return datetime.now(UTC)


def _owned_artefact(db: Session, user: User, artefact_id: str) -> Artefact:
    try:
        aid = uuid.UUID(artefact_id)
    except ValueError as exc:
        raise NotFound("Artefact not found") from exc
    row = db.scalar(
        select(Artefact).where(
            Artefact.id == aid,
            Artefact.user_id == user.id,
            Artefact.deleted_at.is_(None),
        )
    )
    if row is None:
        raise NotFound("Artefact not found")
    return row


def _tags_for(db: Session, user: User, artefact_id: uuid.UUID) -> list[str]:
    return list(
        db.scalars(
            select(Tag.name)
            .join(artefact_tags, artefact_tags.c.tag_id == Tag.id)
            .where(artefact_tags.c.artefact_id == artefact_id, Tag.user_id == user.id)
            .order_by(Tag.name)
        ).all()
    )


def _sync_tags(db: Session, user: User, artefact: Artefact, names: list[str]) -> None:
    db.execute(artefact_tags.delete().where(artefact_tags.c.artefact_id == artefact.id))
    for raw in {n.strip() for n in names if n and n.strip()}:
        tag = db.scalar(select(Tag).where(Tag.user_id == user.id, Tag.name == raw))
        if tag is None:
            tag = Tag(user_id=user.id, name=raw[:64])
            db.add(tag)
            db.flush()
        db.execute(insert(artefact_tags).values(artefact_id=artefact.id, tag_id=tag.id))


def _serialize(db: Session, artefact: Artefact, user: User) -> dict:
    image_path = None
    if artefact.image_key:
        image_path = f"/canvas/{artefact.id}/image"
    return ArtefactOut(
        id=str(artefact.id),
        type=artefact.artefact_type.value,
        title=artefact.title,
        body=artefact.body,
        data=artefact.data,
        timestamp_seconds=(
            float(artefact.timestamp_seconds)
            if artefact.timestamp_seconds is not None
            else None
        ),
        color=artefact.color,
        pinned=artefact.pinned,
        position=artefact.position,
        tags=_tags_for(db, user, artefact.id),
        image_path=image_path,
        created_at=artefact.created_at,
        updated_at=artefact.updated_at,
    ).model_dump(mode="json")


def list_for_video(db: Session, user: User, video_id: str, kind: str | None) -> dict:
    video = get_owned(db, Video, user, video_id)
    stmt = select(Artefact).where(
        Artefact.video_id == video.id,
        Artefact.user_id == user.id,
        Artefact.deleted_at.is_(None),
    )
    if kind:
        stmt = stmt.where(Artefact.artefact_type == ArtefactType(kind))
    rows = db.scalars(stmt.order_by(Artefact.position, Artefact.created_at)).all()
    return {"items": [_serialize(db, a, user) for a in rows]}


def _build_data(kind: str, payload: dict) -> dict:
    if kind == "memo":
        return {"items": payload.get("items") or [], "remind_at": payload.get("remind_at")}
    if kind == "checklist":
        return {"items": payload.get("items") or []}
    if kind == "journal":
        return {"mood": payload.get("mood")}
    return {}


def create(db: Session, user: User, video_id: str, data: dict) -> dict:
    video = get_owned(db, Video, user, video_id)
    kind = data["kind"]
    next_position = db.scalar(
        select(func.coalesce(func.max(Artefact.position), -1) + 1).where(
            Artefact.video_id == video.id
        )
    )
    artefact = Artefact(
        user_id=user.id,
        video_id=video.id,
        artefact_type=KIND_TO_TYPE[kind],
        title=data.get("title") or "",
        body=data.get("body") or "",
        data=_build_data(kind, data),
        timestamp_seconds=data.get("timestamp_seconds"),
        color=data.get("color"),
        position=next_position,
    )
    db.add(artefact)
    db.flush()
    _sync_tags(db, user, artefact, data.get("tags") or [])
    db.commit()
    return _serialize(db, artefact, user)


def _capture_frame_jpeg(source_path: str, seconds: float) -> bytes:
    # Server-side processing reads from a private temporary file, not the public media hostname.
    ffmpeg_path = shutil.which("ffmpeg")
    if ffmpeg_path is None:
        raise AppError("Frame capture is unavailable because ffmpeg is not installed")
    cmd = [
        ffmpeg_path, "-hide_banner", "-loglevel", "error",
        "-ss", f"{seconds:.3f}", "-i", source_path,
        "-frames:v", "1", "-vf", "scale=1280:-2",
        "-f", "image2", "-c:v", "mjpeg", "pipe:1",
    ]
    proc = subprocess.run(  # noqa: S603 -- fixed argv, never passed through a shell
        cmd, capture_output=True, timeout=60
    )
    if proc.returncode != 0 or not proc.stdout:
        raise AppError("Could not capture that frame")
    return proc.stdout


async def create_photo_card(
    db: Session,
    user: User,
    video_id: str,
    *,
    image: UploadFile | None,
    caption: str | None,
    frame_style: str,
    timestamp_seconds: float | None,
) -> dict:
    if (image is None) == (timestamp_seconds is None):
        raise AppError("Send either an image or a timestamp, not both and not neither")

    video = get_owned(db, Video, user, video_id)
    artefact_id = uuid.uuid4()
    storage = get_storage()

    if image is not None:
        if image.content_type not in ALLOWED_IMAGE_TYPES:
            raise AppError("Image must be JPEG, PNG or WebP")
        body = await image.read(MAX_IMAGE_BYTES + 1)
        if len(body) > MAX_IMAGE_BYTES:
            raise AppError("Image is larger than 10 MB")
        ext = {"image/jpeg": "jpg", "image/png": "png", "image/webp": "webp"}[image.content_type]
        content_type = image.content_type
    else:
        if video.status.value != "ready":
            raise AppError("Video is still processing")
        original_key = paths.original_key(
            user.public_id, video.public_id, _ext(video.original_filename)
        )
        with tempfile.TemporaryDirectory(prefix="rmt-canvas-frame-") as tmp:
            source = Path(tmp) / f"source.{_ext(video.original_filename)}"
            await asyncio.to_thread(storage.get_file, original_key, source)
            if timestamp_seconds is None:
                raise AppError("A frame timestamp is required")
            body = await asyncio.to_thread(_capture_frame_jpeg, str(source), timestamp_seconds)
        ext, content_type = "jpg", "image/jpeg"

    image_key = paths.canvas_image_key(user.public_id, str(artefact_id), ext)
    storage.put_bytes(image_key, body, content_type=content_type)

    next_position = db.scalar(
        select(func.coalesce(func.max(Artefact.position), -1) + 1).where(
            Artefact.video_id == video.id
        )
    )
    artefact = Artefact(
        id=artefact_id,
        user_id=user.id,
        video_id=video.id,
        artefact_type=ArtefactType.photo_card,
        title=caption or "",
        body="",
        data={"frame_style": frame_style, "caption": caption or ""},
        image_key=image_key,
        timestamp_seconds=timestamp_seconds,
        position=next_position,
    )
    db.add(artefact)
    db.commit()
    return _serialize(db, artefact, user)


def _ext(filename: str) -> str:
    return filename.rsplit(".", 1)[-1].lower() if "." in filename else "mp4"


def save_order(db: Session, user: User, video_id: str, artefact_ids: list[str]) -> None:
    video = get_owned(db, Video, user, video_id)
    ids = [uuid.UUID(a) for a in artefact_ids]
    rows = {
        a.id: a
        for a in db.scalars(
            select(Artefact).where(
                Artefact.video_id == video.id,
                Artefact.user_id == user.id,
                Artefact.id.in_(ids),
                Artefact.deleted_at.is_(None),
            )
        ).all()
    }
    if len(rows) != len(ids):
        raise AppError("Some artefacts do not belong to this video")
    for position, aid in enumerate(ids):
        rows[aid].position = position
    db.commit()


def export_for_video(db: Session, user: User, video_id: str, fmt: str) -> str:
    if fmt != "markdown":
        raise AppError("PDF export is not available yet", details={"status": 501})
    video = get_owned(db, Video, user, video_id)
    items = db.scalars(
        select(Artefact)
        .where(
            Artefact.video_id == video.id,
            Artefact.user_id == user.id,
            Artefact.deleted_at.is_(None),
        )
        .order_by(Artefact.timestamp_seconds.nulls_last(), Artefact.position)
    ).all()

    lines = [f"# {video.title}", ""]
    for a in items:
        stamp = ""
        if a.timestamp_seconds is not None:
            total = int(a.timestamp_seconds)
            stamp = f" [{total // 60:02d}:{total % 60:02d}]"
        heading = f"## {a.artefact_type.value.replace('_', ' ').title()}{stamp} {a.title}"
        lines.append(heading.rstrip())
        lines.append("")
        if a.body:
            lines.append(a.body)
            lines.append("")
    return "\n".join(lines)


def timeline(db: Session, user: User, limit: int, cursor: str | None) -> dict:
    stmt = (
        select(Artefact, Video.public_id, Video.title)
        .join(Video, Video.id == Artefact.video_id)
        .where(Artefact.user_id == user.id, Artefact.deleted_at.is_(None))
    )
    if cursor:
        stmt = stmt.where(Artefact.created_at < datetime.fromisoformat(cursor))
    rows = db.execute(stmt.order_by(Artefact.created_at.desc()).limit(limit + 1)).all()

    page = rows[:limit]
    next_cursor = page[-1][0].created_at.isoformat() if len(rows) > limit else None
    return {
        "items": [
            {
                "video_public_id": pub,
                "video_title": title,
                "artefact": _serialize(db, artefact, user),
            }
            for artefact, pub, title in page
        ],
        "next_cursor": next_cursor,
    }


def get(db: Session, user: User, artefact_id: str) -> dict:
    return _serialize(db, _owned_artefact(db, user, artefact_id), user)


def update(db: Session, user: User, artefact_id: str, data: dict) -> dict:
    artefact = _owned_artefact(db, user, artefact_id)
    for field in ("title", "body", "timestamp_seconds", "color"):
        if field in data:
            setattr(artefact, field, data[field])
    if "items" in data or "mood" in data:
        artefact.data = {**artefact.data, **{k: data[k] for k in ("items", "mood") if k in data}}
    if "tags" in data:
        _sync_tags(db, user, artefact, data["tags"] or [])
    artefact.updated_at = _now()
    db.commit()
    return _serialize(db, artefact, user)


def delete(db: Session, user: User, artefact_id: str) -> None:
    artefact = _owned_artefact(db, user, artefact_id)
    artefact.deleted_at = _now()
    db.commit()


def signed_image_url(db: Session, user: User, artefact_id: str) -> str:
    artefact = _owned_artefact(db, user, artefact_id)
    if not artefact.image_key:
        raise NotFound("This artefact has no image")
    return get_storage().presigned_url(artefact.image_key, get_settings().signed_url_ttl_seconds)
