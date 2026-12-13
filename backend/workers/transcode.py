import logging
import tempfile
import uuid
from decimal import Decimal
from pathlib import Path

from sqlalchemy import update
import subprocess
import time

from app.config import get_settings
from app.core.errors import UnprocessableMedia
from app.core.metrics import TRANSCODE_SECONDS, TRANSCODES
from app.db.session import SessionLocal
from app.models.user import User
from app.models.video import Video, VideoRendition, VideoStatus
from app.storage import paths
from app.storage.base import get_storage
from workers import metadata, thumbnails, transcripts, virus_scan
from workers.celery_app import celery_app

log = logging.getLogger(__name__)

PROFILE_HEIGHT = {"360p": 360, "720p": 720, "1080p": 1080}
PROFILE_BITRATE_KBPS = {"360p": 800, "720p": 2500, "1080p": 5000}
CONTENT_TYPES = {".m3u8": "application/vnd.apple.mpegurl", ".ts": "video/mp2t"}


def _even(n: int) -> int:
    return n - (n % 2)


def _profiles_for(source_height: int, wanted: list[str]) -> list[str]:
    """Only profiles at or below the source height. Always keep at least the smallest one."""
    usable = [p for p in wanted if p in PROFILE_HEIGHT and PROFILE_HEIGHT[p] <= source_height]
    if usable:
        return usable
    return [min(wanted, key=lambda p: PROFILE_HEIGHT[p])]


def _transcode(src: Path, out_dir: Path, name: str, src_w: int, src_h: int, seg_seconds: int) -> tuple[int, int]:
    height = PROFILE_HEIGHT[name]
    width = _even(round(src_w * height / src_h))
    out_dir.mkdir(parents=True, exist_ok=True)
    cmd = [
        "ffmpeg", "-hide_banner", "-loglevel", "error", "-y",
        "-i", str(src),
        "-map", "0:v:0", "-map", "0:a:0?",          # audio is optional
        "-vf", f"scale={width}:{height}",
        "-c:v", "libx264", "-preset", "veryfast", "-crf", "23", "-pix_fmt", "yuv420p",
        "-c:a", "aac", "-b:a", "128k", "-ac", "2",
        "-f", "hls", "-hls_time", str(seg_seconds), "-hls_playlist_type", "vod",
        "-hls_segment_filename", str(out_dir / "seg_%03d.ts"),
        str(out_dir / "index.m3u8"),
    ]
    subprocess.run(cmd, check=True, timeout=6 * 3600)
    return width, height


def _upload_dir(storage, local_dir: Path, key_prefix: str) -> int:
    total = 0
    for file in sorted(local_dir.iterdir()):
        content_type = CONTENT_TYPES.get(file.suffix)
        storage.put_file(key_prefix + file.name, file, content_type=content_type)
        total += file.stat().st_size
    return total


def _apply_metadata(video: Video, info: dict) -> None:
    video.duration_seconds = Decimal(str(info["duration_seconds"]))
    video.width = info["width"]
    video.height = info["height"]
    video.codec = info["codec"]
    video.fps = Decimal(str(info["fps"])) if info["fps"] else None
    video.recorded_at = info["recorded_at"]
    video.latitude = info["latitude"]
    video.longitude = info["longitude"]


def _mark_failed(video_id: uuid.UUID, message: str) -> None:
    with SessionLocal() as db:
        video = db.get(Video, video_id)
        if video is not None:
            video.status = VideoStatus.failed
            video.error_message = message[:500]
            db.commit()


@celery_app.task(name="workers.transcode.process_video")
def process_video(video_id: str) -> str:
    settings = get_settings()
    storage = get_storage()
    vid = uuid.UUID(video_id)

    with SessionLocal() as db:
        video = db.get(Video, vid)
        if video is None or video.deleted_at is not None or video.status != VideoStatus.processing:
            return "skipped"
        owner = db.get(User, video.user_id)
        owner_pub = owner.public_id
        video_pub = video.public_id
        ext = video.original_filename.rsplit(".", 1)[-1].lower()
        original_key = paths.original_key(owner_pub, video_pub, ext)
        seg_seconds = settings.hls_segment_seconds
        wanted = settings.transcode_profiles
        generate_preview = settings.generate_hover_preview
        do_transcripts = settings.enable_transcripts
        do_scan = settings.enable_virus_scan

    started = time.perf_counter()
    outcome = "failed"
    try:
        with tempfile.TemporaryDirectory(prefix="rmt-") as tmp:
            work = Path(tmp)
            src = work / f"source.{ext}"
            storage.get_file(original_key, src)

            if do_scan:
                result = virus_scan.scan_file(src)
                if not result.clean:
                    raise UnprocessableMedia(f"Rejected: malware signature {result.signature}")

            info = metadata.probe(src)
            if not info["has_audio"]:
                log.info("video %s has no audio track", video_pub)

            profiles = _profiles_for(info["height"], wanted)
            rendition_rows = []
            total_bytes = 0
            for name in profiles:
                out_dir = work / name
                width, height = _transcode(
                    src, out_dir, name, info["width"], info["height"], seg_seconds
                )
                size = _upload_dir(storage, out_dir, paths.rendition_dir(owner_pub, video_pub, name))
                total_bytes += size
                rendition_rows.append(
                    VideoRendition(
                        video_id=vid,
                        name=name,
                        width=width,
                        height=height,
                        bitrate_kbps=PROFILE_BITRATE_KBPS[name],
                        size_bytes=size,
                    )
                )

            thumb = thumbnails.make_thumbnail(src, work, info["duration_seconds"])
            storage.put_file(paths.thumb_key(owner_pub, video_pub), thumb, content_type="image/jpeg")

            if generate_preview:
                preview = thumbnails.make_preview(src, work, info["duration_seconds"])
                storage.put_file(paths.preview_key(owner_pub, video_pub), preview, content_type="video/webm")

            with SessionLocal() as db:
                video = db.get(Video, vid)
                _apply_metadata(video, info)
                db.add_all(rendition_rows)
                db.flush()
                if do_transcripts:
                    transcripts.transcribe(db, vid, src)
                db.execute(
                    update(User)
                    .where(User.id == video.user_id)
                    .values(used_bytes=User.used_bytes + total_bytes)
                )
                video.status = VideoStatus.ready
                video.error_message = None
                db.commit()

        log.info("video %s ready (%d renditions)", video_pub, len(profiles))
        outcome = "ready"
        return "ready"

    except UnprocessableMedia as exc:
        log.warning("video %s rejected: %s", video_pub, exc.message)
        _mark_failed(vid, exc.message)
        return "failed"
    except Exception:
        log.exception("video %s failed during processing", video_pub)
        _mark_failed(vid, "Processing failed. Try again or upload a different file.")
        return "failed"
    finally:
        # A retry must never inherit half-written HLS fragments from the failed run.
        if outcome != "ready":
            # Cleanup is best-effort: a storage outage must not hide the original
            # transcode failure or prevent the task metrics from being recorded.
            for profile in settings.transcode_profiles:
                try:
                    storage.delete_prefix(paths.rendition_dir(owner_pub, video_pub, profile))
                except Exception:
                    log.exception("could not clean partial %s rendition for %s", profile, video_pub)
            for key in (paths.thumb_key(owner_pub, video_pub), paths.preview_key(owner_pub, video_pub)):
                try:
                    storage.delete_object(key)
                except Exception:
                    log.exception("could not clean partial media object %s", key)
            try:
                with SessionLocal() as cleanup_db:
                    cleanup_db.query(VideoRendition).filter(VideoRendition.video_id == vid).delete()
                    cleanup_db.commit()
            except Exception:
                log.exception("could not clean rendition rows for %s", video_pub)
        TRANSCODES.labels(outcome=outcome).inc()
        TRANSCODE_SECONDS.observe(time.perf_counter() - started)
