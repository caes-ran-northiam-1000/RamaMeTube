"""SQLAlchemy model package. Import modules here so metadata is complete for Alembic."""

from app.models import (
    artefact,
    audit_log,
    collection,
    device,
    export_job,
    search_history,
    share_link,
    tag,
    transcript,
    upload_session,
    user,
    video,
    watch_state,
)

__all__ = [
    "artefact",
    "audit_log",
    "collection",
    "device",
    "export_job",
    "search_history",
    "share_link",
    "tag",
    "transcript",
    "upload_session",
    "user",
    "video",
    "watch_state",
]
