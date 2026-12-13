from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models.artefact import Artefact, ArtefactType
from app.models.tag import Tag, video_tags
from app.models.transcript import TranscriptSegment
from app.models.user import User
from app.models.video import Video

NOTE_TYPES = [ArtefactType.note, ArtefactType.memo, ArtefactType.checklist]


def search(db: Session, user: User, q: str, scope: str, limit: int) -> dict:
    # websearch_to_tsquery accepts arbitrary user text without raising syntax errors.
    tsq = func.websearch_to_tsquery("simple", q)
    hits: list[dict] = []

    if scope in ("all", "titles"):
        rows = db.execute(
            select(Video.public_id, Video.title)
            .where(
                Video.user_id == user.id,
                Video.deleted_at.is_(None),
                (Video.search.op("@@")(tsq)) | Video.title.icontains(q, autoescape=True),
            )
            .limit(limit)
        ).all()
        hits += [
            {"kind": "video", "video_id": pub, "snippet": title, "timestamp_seconds": None}
            for pub, title in rows
        ]

    if scope in ("all", "tags"):
        rows = db.execute(
            select(Video.public_id, Tag.name)
            .join(video_tags, video_tags.c.video_id == Video.id)
            .join(Tag, Tag.id == video_tags.c.tag_id)
            .where(
                Video.user_id == user.id,
                Video.deleted_at.is_(None),
                Tag.name.icontains(q, autoescape=True),
            )
            .limit(limit)
        ).all()
        hits += [
            {"kind": "tag", "video_id": pub, "snippet": name, "timestamp_seconds": None}
            for pub, name in rows
        ]

    if scope in ("all", "notes", "journal"):
        types = NOTE_TYPES if scope in ("all", "notes") else [ArtefactType.journal]
        if scope == "all":
            types = NOTE_TYPES + [ArtefactType.journal]
        rows = db.execute(
            select(
                Video.public_id,
                func.ts_headline("simple", Artefact.body, tsq).label("snippet"),
                Artefact.timestamp_seconds,
                Artefact.artefact_type,
            )
            .join(Video, Video.id == Artefact.video_id)
            .where(
                Artefact.user_id == user.id,
                Artefact.deleted_at.is_(None),
                Artefact.artefact_type.in_(types),
                Artefact.search.op("@@")(tsq),
            )
            .limit(limit)
        ).all()
        hits += [
            {
                "kind": "journal" if art_type == ArtefactType.journal else "note",
                "video_id": pub,
                "snippet": snippet,
                "timestamp_seconds": float(ts) if ts is not None else None,
            }
            for pub, snippet, ts, art_type in rows
        ]

    if scope in ("all", "transcripts"):
        rows = db.execute(
            select(
                Video.public_id,
                func.ts_headline("simple", TranscriptSegment.text, tsq).label("snippet"),
                TranscriptSegment.start_seconds,
            )
            .join(Video, Video.id == TranscriptSegment.video_id)
            .where(
                Video.user_id == user.id,
                Video.deleted_at.is_(None),
                TranscriptSegment.search.op("@@")(tsq),
            )
            .limit(limit)
        ).all()
        hits += [
            {
                "kind": "transcript",
                "video_id": pub,
                "snippet": snippet,
                "timestamp_seconds": float(start),
            }
            for pub, snippet, start in rows
        ]

    return {"query": q, "results": hits[:limit]}
