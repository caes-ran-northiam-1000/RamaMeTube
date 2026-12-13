import uuid
from decimal import Decimal

from sqlalchemy import BigInteger, Computed, ForeignKey, Index, Numeric, Text, text
from sqlalchemy.dialects.postgresql import TSVECTOR, UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class TranscriptSegment(Base):
    """One timed line of an auto-generated transcript. Only written when ENABLE_TRANSCRIPTS=true."""

    __tablename__ = "transcript_segments"
    __table_args__ = (
        Index("transcript_video_idx", "video_id", "start_seconds"),
        Index("transcript_search_idx", "search", postgresql_using="gin"),
    )

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    video_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("videos.id", ondelete="CASCADE"), nullable=False
    )
    language: Mapped[str] = mapped_column(Text, nullable=False, server_default="en")
    start_seconds: Mapped[Decimal] = mapped_column(Numeric(10, 3), nullable=False)
    end_seconds: Mapped[Decimal] = mapped_column(Numeric(10, 3), nullable=False)
    text: Mapped[str] = mapped_column(Text, nullable=False)

    search: Mapped[str | None] = mapped_column(
        TSVECTOR,
        Computed("to_tsvector('simple', text)", persisted=True),
    )
