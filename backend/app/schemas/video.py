from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field

from app.models.video import VideoStatus


class RenditionOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    name: str
    width: int
    height: int
    bitrate_kbps: int | None = None


class VideoOut(BaseModel):
    """Summary used in lists and cards."""

    model_config = ConfigDict(from_attributes=True)

    public_id: str
    title: str
    folder_path: str
    status: VideoStatus
    duration_seconds: float | None = None
    width: int | None = None
    height: int | None = None
    size_bytes: int
    is_favorite: bool
    watch_later: bool
    created_at: datetime
    updated_at: datetime


class VideoDetailOut(VideoOut):
    description: str = ""
    original_filename: str
    error_message: str | None = None
    codec: str | None = None
    fps: float | None = None
    recorded_at: datetime | None = None
    renditions: list[RenditionOut] = []
    tags: list[str] = []
    watch_position_seconds: float | None = None


class VideoListOut(BaseModel):
    items: list[VideoOut]
    next_cursor: str | None = None


class VideoUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=255)
    folder_path: str | None = Field(default=None, max_length=1024)
    is_favorite: bool | None = None
    watch_later: bool | None = None
    tags: list[str] | None = None
