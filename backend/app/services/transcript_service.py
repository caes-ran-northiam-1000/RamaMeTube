import re

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.permissions import get_owned
from app.models.transcript import TranscriptSegment
from app.models.user import User
from app.models.video import Video

MAX_CHAPTERS = 15
PAUSE_SECONDS = 16.0
MIN_CHAPTER_SECONDS = 75.0
MAX_SECTION_SECONDS = 420.0


def _title(text: str, index: int) -> str:
    cleaned = re.sub(r"\s+", " ", re.sub(r"[^\w\s'-]", "", text)).strip()
    words = cleaned.split()
    return " ".join(words[:8])[:72] or f"Section {index}"


def suggest_chapters(db: Session, user: User, video_id: str) -> dict:
    video = get_owned(db, Video, user, video_id)
    segments = db.scalars(
        select(TranscriptSegment)
        .where(TranscriptSegment.video_id == video.id)
        .order_by(TranscriptSegment.start_seconds, TranscriptSegment.id)
    ).all()
    if not segments:
        return {"items": [], "source_count": 0}

    first = segments[0]
    chapters = [{
        "title": _title(first.text, 1),
        "start_seconds": float(first.start_seconds),
        "reason": "opening",
    }]
    chapter_start = float(first.start_seconds)

    for previous, current in zip(segments, segments[1:]):
        start = float(current.start_seconds)
        gap = start - float(previous.end_seconds)
        elapsed = start - chapter_start
        reason: str | None = None
        if elapsed >= MIN_CHAPTER_SECONDS and gap >= PAUSE_SECONDS:
            reason = "pause"
        elif elapsed >= MAX_SECTION_SECONDS:
            reason = "interval"
        if reason and len(chapters) < MAX_CHAPTERS:
            chapters.append({
                "title": _title(current.text, len(chapters) + 1),
                "start_seconds": start,
                "reason": reason,
            })
            chapter_start = start

    return {
        "items": chapters,
        "source_count": len(segments),
    }
