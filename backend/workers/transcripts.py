import logging
from functools import lru_cache
from pathlib import Path

from sqlalchemy.orm import Session

from app.models.transcript import TranscriptSegment

log = logging.getLogger(__name__)
MODEL_SIZE = "small"


@lru_cache
def _model():
    from faster_whisper import WhisperModel

    return WhisperModel(MODEL_SIZE, device="cpu", compute_type="int8")


def transcribe(db: Session, video_id, src: Path) -> int:
    """Write timed transcript segments for one video. Returns how many were written."""
    try:
        import faster_whisper  # noqa: F401
    except ImportError:
        log.warning("faster-whisper is not installed; skipping transcript for %s", video_id)
        return 0

    segments, info = _model().transcribe(str(src), vad_filter=True)
    rows = [
        TranscriptSegment(
            video_id=video_id,
            language=info.language or "en",
            start_seconds=round(seg.start, 3),
            end_seconds=round(seg.end, 3),
            text=seg.text.strip(),
        )
        for seg in segments
        if seg.text.strip()
    ]
    db.add_all(rows)
    db.flush()
    return len(rows)
