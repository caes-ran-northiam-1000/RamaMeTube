import enum
import uuid
from datetime import datetime

from sqlalchemy import (
    CHAR,
    BigInteger,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    Text,
    text,
)
from sqlalchemy import Enum as SAEnum
from sqlalchemy.dialects.postgresql import ARRAY, UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class UploadStatus(str, enum.Enum):
    open = "open"
    complete = "complete"
    aborted = "aborted"
    expired = "expired"


class UploadSession(Base):
    """State of one resumable chunked upload. Chunks live in the scratch volume at tmp_path."""

    __tablename__ = "upload_sessions"
    __table_args__ = (
        Index("upload_sessions_user_idx", "user_id", "status"),
        Index(
            "upload_sessions_expiry_idx",
            "expires_at",
            postgresql_where=text("status = 'open'"),
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()")
    )
    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )

    filename: Mapped[str] = mapped_column(Text, nullable=False)
    content_type: Mapped[str | None] = mapped_column(Text)
    size_bytes: Mapped[int] = mapped_column(BigInteger, nullable=False)
    chunk_size: Mapped[int] = mapped_column(Integer, nullable=False)
    total_chunks: Mapped[int] = mapped_column(Integer, nullable=False)

    # Chunk indexes already received. Re-sending a chunk is a no-op.
    received_chunks: Mapped[list[int]] = mapped_column(
        ARRAY(Integer), nullable=False, server_default=text("'{}'")
    )

    sha256: Mapped[str | None] = mapped_column(CHAR(64))
    folder_path: Mapped[str] = mapped_column(Text, nullable=False, server_default="/")
    title: Mapped[str | None] = mapped_column(Text)

    status: Mapped[UploadStatus] = mapped_column(
        SAEnum(UploadStatus, name="upload_status", values_callable=lambda e: [m.value for m in e]),
        nullable=False,
        server_default=UploadStatus.open.value,
    )
    tmp_path: Mapped[str] = mapped_column(Text, nullable=False)

    video_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("videos.id", ondelete="SET NULL")
    )

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=text("now()")
    )
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
