import enum
import uuid
from datetime import datetime

from sqlalchemy import (
    Column,
    DateTime,
    ForeignKey,
    Integer,
    Table,
    Text,
    UniqueConstraint,
    text,
)
from sqlalchemy import Enum as SAEnum
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class CollectionKind(enum.StrEnum):
    manual = "manual"
    smart = "smart"


class Collection(Base):
    __tablename__ = "collections"
    __table_args__ = (UniqueConstraint("user_id", "name", name="collections_user_name_key"),)

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()")
    )
    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    name: Mapped[str] = mapped_column(Text, nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False, server_default="")
    sort_mode: Mapped[str] = mapped_column(Text, nullable=False, server_default="manual")
    kind: Mapped[CollectionKind] = mapped_column(
        SAEnum(
            CollectionKind,
            name="collection_kind",
            values_callable=lambda e: [m.value for m in e],
        ),
        nullable=False,
        server_default=CollectionKind.manual.value,
    )
    # Smart collections only, e.g. {"unwatched": true, "min_duration_seconds": 600}.
    # Combined with AND and translated to a query at read time.
    rules: Mapped[dict | None] = mapped_column(JSONB)
    sort_order: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("0"))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=text("now()")
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=text("now()"),
        onupdate=text("now()"),
    )


# Manual collections: membership and order. Deleting a collection removes these rows
# only; the videos themselves are untouched.
collection_videos = Table(
    "collection_videos",
    Base.metadata,
    Column(
        "collection_id",
        UUID(as_uuid=True),
        ForeignKey("collections.id", ondelete="CASCADE"),
        primary_key=True,
    ),
    Column(
        "video_id",
        UUID(as_uuid=True),
        ForeignKey("videos.id", ondelete="CASCADE"),
        primary_key=True,
    ),
    Column("position", Integer, nullable=False, server_default=text("0")),
    Column("added_at", DateTime(timezone=True), nullable=False, server_default=text("now()")),
)
