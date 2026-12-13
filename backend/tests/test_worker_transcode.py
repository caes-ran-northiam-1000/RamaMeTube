import shutil
import subprocess
from decimal import Decimal
from pathlib import Path

import pytest
from sqlalchemy import select

from app.config import get_settings
from app.db.session import SessionLocal
from app.models.user import User
from app.models.video import Video, VideoRendition, VideoStatus
from app.storage import paths
from app.storage.base import get_storage
from workers.transcode import process_video


@pytest.mark.skipif(
    not shutil.which("ffmpeg") or not shutil.which("ffprobe"),
    reason="FFmpeg and ffprobe are required for the worker integration test",
)
def test_worker_transcodes_a_short_video_to_ready(monkeypatch, make_user, tmp_path):
    owner_info = make_user("worker-e2e@example.com")
    settings = get_settings()
    monkeypatch.setattr(settings, "transcode_profiles", ["360p"])
    monkeypatch.setattr(settings, "hls_segment_seconds", 1)
    monkeypatch.setattr(settings, "generate_hover_preview", False)
    monkeypatch.setattr(settings, "enable_transcripts", False)
    monkeypatch.setattr(settings, "enable_virus_scan", False)

    work = tmp_path / "worker-fixture.mp4"
    try:
        subprocess.run(
            [
                "ffmpeg", "-hide_banner", "-loglevel", "error", "-y",
                "-f", "lavfi", "-i", "testsrc=size=320x180:rate=24",
                "-t", "3", "-an", "-c:v", "libx264", "-pix_fmt", "yuv420p",
                str(work),
            ],
            check=True,
            timeout=120,
        )

        with SessionLocal() as db:
            owner = db.scalar(select(User).where(User.email == owner_info["email"]))
            video = Video(
                user_id=owner.id,
                title="Worker integration fixture",
                original_filename="fixture.mp4",
                status=VideoStatus.processing,
                size_bytes=work.stat().st_size,
                duration_seconds=Decimal("3"),
            )
            db.add(video)
            db.commit()
            db.refresh(video)
            video_id = video.id
            video_public_id = video.public_id
            owner_public_id = owner.public_id

        storage = get_storage()
        original_key = paths.original_key(owner_public_id, video_public_id, "mp4")
        storage.put_file(original_key, work, content_type="video/mp4")

        assert process_video.run(str(video_id)) == "ready"

        with SessionLocal() as db:
            saved = db.get(Video, video_id)
            assert saved is not None
            assert saved.status == VideoStatus.ready
            assert saved.duration_seconds is not None and float(saved.duration_seconds) > 0
            renditions = db.scalars(
                select(VideoRendition).where(VideoRendition.video_id == video_id)
            ).all()
            assert [rendition.name for rendition in renditions] == ["360p"]

        playlist = storage.read_text(
            paths.rendition_playlist_key(owner_public_id, video_public_id, "360p")
        )
        assert "#EXTM3U" in playlist
        assert "seg_" in playlist
        assert storage.read_bytes(paths.thumb_key(owner_public_id, video_public_id)).startswith(b"\xff\xd8")
    finally:
        work.unlink(missing_ok=True)
