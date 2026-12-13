import enum
import uuid
from datetime import datetime
from decimal import Decimal

from sqlalchemy import (
    Boolean,
    Computed,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    Numeric,
    Text,
    text,
)
from sqlalchemy import Enum as SAEnum
from sqlalchemy.dialects.postgresql import JSONB, TSVECTOR, UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class ArtefactType(str, enum.Enum):
    note = "note"
    memo = "memo"
    journal = "journal"
    photo_card = "photo_card"
    checklist = "checklist"
    link = "link"
    voice = "voice"
    sketch = "sketch"


class Artefact(Base):
    """Canvas item attached to a video: note, memo, journal entry, photo card and so on.

    `data` holds the type-specific fields (see the table in database-schema.md).
    """

    __tablename__ = "artefacts"
    __table_args__ = (
        Index(
            "artefacts_video_idx",
            "video_id",
            "position",
            postgresql_where=text("deleted_at IS NULL"),
        ),
        Index(
            "artefacts_timeline_idx",
            "user_id",
            text("created_at DESC"),
            postgresql_where=text("deleted_at IS NULL"),
        ),
        Index("artefacts_search_idx", "search", postgresql_using="gin"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()")
    )
    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    video_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("videos.id", ondelete="CASCADE"), nullable=False
    )

    # Column is named "type"; the attribute is artefact_type to avoid shadowing the builtin.
    artefact_type: Mapped[ArtefactType] = mapped_column(
        "type",
        SAEnum(ArtefactType, name="artefact_type", values_callable=lambda e: [m.value for m in e]),
        nullable=False,
    )
    title: Mapped[str] = mapped_column(Text, nullable=False, server_default="")
    body: Mapped[str] = mapped_column(Text, nullable=False, server_default="")  # Markdown
    data: Mapped[dict] = mapped_column(JSONB, nullable=False, server_default=text("'{}'::jsonb"))

    timestamp_seconds: Mapped[Decimal | None] = mapped_column(Numeric(10, 3))
    color: Mapped[str | None] = mapped_column(Text)
    pinned: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default=text("false"))
    position: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("0"))
    image_key: Mapped[str | None] = mapped_column(Text)   # object-storage key for photo cards

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=text("now()")
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=text("now()"),
        onupdate=text("now()"),
    )
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    search: Mapped[str | None] = mapped_column(
        TSVECTOR,
        Computed(
            "to_tsvector('simple', coalesce(title,'') || ' ' || coalesce(body,''))",
            persisted=True,
        ),
    )
