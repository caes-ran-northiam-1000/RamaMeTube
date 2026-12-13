import json
import logging
import tempfile
import uuid
import zipfile
from datetime import datetime, timedelta, timezone
from pathlib import Path

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db.session import SessionLocal
from app.models.artefact import Artefact
from app.models.collection import Collection, collection_videos
from app.models.export_job import ExportJob, JobStatus
from app.models.tag import Tag, artefact_tags
from app.models.user import User
from app.models.video import Video
from app.models.watch_state import WatchState
from app.storage import paths
from app.storage.base import get_storage
from workers.celery_app import celery_app

log = logging.getLogger(__name__)

EXPORT_TTL = timedelta(days=7)


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _iso(value) -> str | None:
    return value.isoformat() if value else None


def _artefact_tags(db: Session, user: User, artefact_id) -> list[str]:
    return list(
        db.scalars(
            select(Tag.name)
            .join(artefact_tags, artefact_tags.c.tag_id == Tag.id)
            .where(artefact_tags.c.artefact_id == artefact_id, Tag.user_id == user.id)
        ).all()
    )


def _notes_markdown(video: Video, artefacts: list[Artefact]) -> str:
    lines = [f"# {video.title}", ""]
    for a in artefacts:
        stamp = ""
        if a.timestamp_seconds is not None:
            total = int(a.timestamp_seconds)
            stamp = f" [{total // 60:02d}:{total % 60:02d}]"
        lines.append(f"## {a.artefact_type.value.replace('_', ' ').title()}{stamp} {a.title}".rstrip())
        lines.append("")
        if a.body:
            lines.append(a.body)
            lines.append("")
    return "\n".join(lines)


def _write_archive(db: Session, user: User, zip_path: Path, work: Path) -> None:
    storage = get_storage()
    videos = db.scalars(
        select(Video).where(Video.user_id == user.id, Video.deleted_at.is_(None)).order_by(Video.created_at)
    ).all()

    manifest: dict = {
        "exported_at": _iso(_now()),
        "user": {"email": user.email, "display_name": user.display_name},
        "videos": [],
        "artefacts": [],
        "collections": [],
        "watch_states": [],
    }

    with zipfile.ZipFile(zip_path, "w", compression=zipfile.ZIP_DEFLATED) as archive:
        for video in videos:
            ext = video.original_filename.rsplit(".", 1)[-1].lower()
            local = work / f"{video.public_id}.{ext}"
            arcname = f"videos/{video.public_id}/{video.original_filename}"
            try:
                storage.get_file(paths.original_key(user.public_id, video.public_id, ext), local)
                # Originals are already compressed, so store them without another pass.
                archive.write(local, arcname, compress_type=zipfile.ZIP_STORED)
            except FileNotFoundError:
                log.warning("original missing for %s; skipped", video.public_id)
            finally:
                local.unlink(missing_ok=True)

            artefacts = db.scalars(
                select(Artefact)
                .where(Artefact.video_id == video.id, Artefact.user_id == user.id, Artefact.deleted_at.is_(None))
                .order_by(Artefact.position)
            ).all()
            archive.writestr(
                f"canvas/{video.public_id}.md",
                _notes_markdown(video, artefacts),
            )

            for a in artefacts:
                if a.image_key:
                    try:
                        image = work / f"{a.id}"
                        storage.get_file(a.image_key, image)
                        ext_img = a.image_key.rsplit(".", 1)[-1]
                        archive.write(image, f"canvas/photocards/{a.id}.{ext_img}", compress_type=zipfile.ZIP_STORED)
                    except FileNotFoundError:
                        log.warning("photo card image missing for %s", a.id)
                    finally:
                        (work / f"{a.id}").unlink(missing_ok=True)

                manifest["artefacts"].append({
                    "id": str(a.id),
                    "video": video.public_id,
                    "type": a.artefact_type.value,
                    "title": a.title,
                    "body": a.body,
                    "data": a.data,
                    "timestamp_seconds": float(a.timestamp_seconds) if a.timestamp_seconds is not None else None,
                    "tags": _artefact_tags(db, user, a.id),
                    "created_at": _iso(a.created_at),
                })

            manifest["videos"].append({
                "id": video.public_id,
                "title": video.title,
                "description": video.description,
                "original_filename": video.original_filename,
                "folder_path": video.folder_path,
                "duration_seconds": float(video.duration_seconds) if video.duration_seconds else None,
                "width": video.width,
                "height": video.height,
                "recorded_at": _iso(video.recorded_at),
                "is_favorite": video.is_favorite,
                "created_at": _iso(video.created_at),
            })

        for collection in db.scalars(select(Collection).where(Collection.user_id == user.id)).all():
            members = db.execute(
                select(Video.public_id, collection_videos.c.position)
                .join(Video, Video.id == collection_videos.c.video_id)
                .where(
                    collection_videos.c.collection_id == collection.id,
                    Video.user_id == user.id,
                )
                .order_by(collection_videos.c.position)
            ).all()
            manifest["collections"].append({
                "name": collection.name,
                "kind": collection.kind.value,
                "videos": [{"id": pub, "position": pos} for pub, pos in members],
            })

        watch_rows = db.execute(
            select(WatchState, Video.public_id)
            .join(Video, Video.id == WatchState.video_id)
            .where(WatchState.user_id == user.id, Video.user_id == user.id)
        ).all()
        for ws, video_public_id in watch_rows:
            manifest["watch_states"].append({
                "video": video_public_id,
                "position_seconds": float(ws.position_seconds),
                "percent": float(ws.percent),
                "completed": ws.completed,
                "last_watched_at": _iso(ws.last_watched_at),
            })

        archive.writestr("manifest.json", json.dumps(manifest, indent=2, ensure_ascii=False))


@celery_app.task(name="workers.backup.build_export")
def build_export(job_id: str) -> str:
    jid = uuid.UUID(job_id)
    storage = get_storage()

    with SessionLocal() as db:
        job = db.get(ExportJob, jid)
        if job is None:
            return "missing"
        user = db.get(User, job.user_id)
        job.status = JobStatus.running
        db.commit()
        user_pub = user.public_id

    try:
        with tempfile.TemporaryDirectory(prefix="rmt-export-") as tmp:
            work = Path(tmp)
            zip_path = work / "export.zip"
            with SessionLocal() as db:
                user = db.get(User, user.id)
                _write_archive(db, user, zip_path, work)

            key = paths.export_key(user_pub, job_id)
            storage.put_file(key, zip_path, content_type="application/zip")
            size = zip_path.stat().st_size

        with SessionLocal() as db:
            job = db.get(ExportJob, jid)
            job.status = JobStatus.ready
            job.storage_key = key
            job.size_bytes = size
            job.expires_at = _now() + EXPORT_TTL
            db.commit()
        log.info("export %s ready (%d bytes)", job_id, size)
        return "ready"

    except Exception:
        log.exception("export %s failed", job_id)
        with SessionLocal() as db:
            job = db.get(ExportJob, jid)
            if job is not None:
                job.status = JobStatus.failed
                db.commit()
        return "failed"


@celery_app.task(name="workers.backup.expire_exports")
def expire_exports() -> int:
    storage = get_storage()
    expired = 0
    with SessionLocal() as db:
        jobs = db.scalars(
            select(ExportJob).where(
                ExportJob.status == JobStatus.ready,
                ExportJob.expires_at.is_not(None),
                ExportJob.expires_at <= _now(),
            )
        ).all()
        for job in jobs:
            if job.storage_key:
                storage.delete_object(job.storage_key)
            job.status = JobStatus.expired
            job.storage_key = None
            expired += 1
        db.commit()
    return expired
