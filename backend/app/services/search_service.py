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
        title_rows = db.execute(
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
            for pub, title in title_rows
        ]

    if scope in ("all", "tags"):
        tag_rows = db.execute(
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
            for pub, name in tag_rows
        ]

    if scope in ("all", "notes", "journal"):
        types = NOTE_TYPES if scope in ("all", "notes") else [ArtefactType.journal]
        if scope == "all":
            types = NOTE_TYPES + [ArtefactType.journal]
        artefact_rows = db.execute(
            select(
                Video.public_id,
                func.ts_headline("simple", Artefact.body, tsq).label("snippet"),
                Artefact.timestamp_seconds.label("timestamp_seconds"),
                Artefact.artefact_type.label("artefact_type"),
            )
            .join(Video, Video.id == Artefact.video_id)
            .where(
                Artefact.user_id == user.id,
                Artefact.deleted_at.is_(None),
                Artefact.artefact_type.in_(types),
                Artefact.search.op("@@")(tsq),
            )
            .limit(limit)
        ).mappings().all()
        hits += [
            {
                "kind": "journal"
                if row["artefact_type"] == ArtefactType.journal
                else "note",
                "video_id": row["public_id"],
                "snippet": row["snippet"],
                "timestamp_seconds": (
                    float(row["timestamp_seconds"])
                    if row["timestamp_seconds"] is not None
                    else None
                ),
            }
            for row in artefact_rows
        ]

    if scope in ("all", "transcripts"):
        transcript_rows = db.execute(
            select(
                Video.public_id,
                func.ts_headline("simple", TranscriptSegment.text, tsq).label("snippet"),
                TranscriptSegment.start_seconds.label("start_seconds"),
            )
            .join(Video, Video.id == TranscriptSegment.video_id)
            .where(
                Video.user_id == user.id,
                Video.deleted_at.is_(None),
                TranscriptSegment.search.op("@@")(tsq),
            )
            .limit(limit)
        ).mappings().all()
        hits += [
            {
                "kind": "transcript",
                "video_id": row["public_id"],
                "snippet": row["snippet"],
                "timestamp_seconds": float(row["start_seconds"]),
            }
            for row in transcript_rows
        ]

    return {"query": q, "results": hits[:limit]}
