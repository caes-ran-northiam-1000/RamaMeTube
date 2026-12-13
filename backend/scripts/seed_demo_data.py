"""Load demo content for local development. Refuses to run outside ENVIRONMENT=development.

    make seed
    python scripts/seed_demo_data.py --force        # only if you know what you are doing

Creates a demo account with three short generated clips, one note on each, and one favourite.
Running it twice is safe: it does nothing if the demo account already has videos.
"""

import argparse
import os
import subprocess
import sys
import tempfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from sqlalchemy import select  # noqa: E402

from app.config import get_settings  # noqa: E402
from app.core.security import hash_password  # noqa: E402
from app.db.session import SessionLocal  # noqa: E402
from app.models.user import User  # noqa: E402
from app.models.video import Video  # noqa: E402
from app.services import canvas_service, upload_service  # noqa: E402

DEMO_EMAIL = "demo@example.com"
DEMO_PASSWORD = os.environ.get("DEMO_PASSWORD", "demo-password-123")

CLIPS = [
    ("Beach walk", "testsrc2=size=640x360:rate=25", "Sunset at the beach", "The light was perfect here."),
    ("Lecture 4", "smptebars=size=640x360:rate=25", "Key idea", "Remember the definition from the start."),
    ("Cooking clip", "mandelbrot=size=640x360:rate=25", "Secret ingredient", "Add the lime at the very end."),
]


def _generate_clip(path: Path, source: str) -> None:
    subprocess.run(
        [
            "ffmpeg", "-hide_banner", "-loglevel", "error", "-y",
            "-f", "lavfi", "-i", source,
            "-f", "lavfi", "-i", "sine=frequency=440:sample_rate=48000",
            "-t", "12", "-c:v", "libx264", "-pix_fmt", "yuv420p",
            "-c:a", "aac", "-shortest", str(path),
        ],
        check=True,
        timeout=300,
    )


def _ingest(db, user: User, clip_path: Path, title: str) -> str:
    """Push a file through the real upload service and transcode it synchronously."""
    from workers.transcode import process_video

    size = clip_path.stat().st_size
    chunk_size = get_settings().upload_chunk_bytes
    init = upload_service.init_upload(db, user, clip_path.name, size, None)
    upload_id = init["upload_id"]

    with open(clip_path, "rb") as handle:
        for index in range(init["total_chunks"]):
            upload_service.store_chunk(db, user, upload_id, index, handle.read(chunk_size), None)

    done = upload_service.finish(db, user, upload_id)
    video = db.scalar(select(Video).where(Video.public_id == done["video_id"]))
    video.title = title
    db.commit()

    # Run the pipeline in-process instead of through the queue, so the demo is ready on return.
    process_video(str(video.id))
    return video.public_id


def seed(force: bool) -> int:
    settings = get_settings()
    if settings.environment != "development" and not force:
        print("Refusing to seed: ENVIRONMENT is not 'development'. Use --force to override.",
              file=sys.stderr)
        return 1

    with SessionLocal() as db:
        user = db.scalar(select(User).where(User.email == DEMO_EMAIL))
        if user is None:
            user = User(
                email=DEMO_EMAIL,
                password_hash=hash_password(DEMO_PASSWORD),
                display_name="Demo",
            )
            db.add(user)
            db.commit()
            db.refresh(user)

        existing = db.scalar(select(Video.id).where(Video.user_id == user.id))
        if existing is not None:
            print("Demo account already has videos; nothing to do.")
            return 0

        with tempfile.TemporaryDirectory(prefix="rmt-seed-") as tmp:
            for index, (title, source, note_title, note_body) in enumerate(CLIPS):
                clip = Path(tmp) / f"{title.replace(' ', '_').lower()}.mp4"
                _generate_clip(clip, source)
                video_pub = _ingest(db, user, clip, title)

                canvas_service.create(
                    db,
                    user,
                    video_pub,
                    {
                        "kind": "note",
                        "title": note_title,
                        "body": note_body,
                        "timestamp_seconds": 5.0,
                        "tags": ["demo"],
                    },
                )
                if index == 0:
                    video = db.scalar(select(Video).where(Video.public_id == video_pub))
                    video.is_favorite = True
                    db.commit()
                print(f"  added {title} ({video_pub})")

    print(f"Demo account ready: {DEMO_EMAIL} / {DEMO_PASSWORD}")
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description="Load demo data (development only).")
    parser.add_argument("--force", action="store_true", help="Run even if ENVIRONMENT is not development.")
    args = parser.parse_args()
    return seed(args.force)


if __name__ == "__main__":
    sys.exit(main())
