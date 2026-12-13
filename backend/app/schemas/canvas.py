from datetime import datetime

from pydantic import BaseModel, ConfigDict


class ArtefactOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    type: str
    title: str
    body: str
    data: dict
    timestamp_seconds: float | None = None
    color: str | None = None
    pinned: bool
    position: int
    tags: list[str] = []
    image_path: str | None = None            # photo cards: relative API path to the signed image
    created_at: datetime
    updated_at: datetime


class ArtefactListOut(BaseModel):
    items: list[ArtefactOut]


class TimelineItemOut(BaseModel):
    video_public_id: str
    video_title: str
    artefact: ArtefactOut


class TimelineOut(BaseModel):
    items: list[TimelineItemOut]
    next_cursor: str | None = None
