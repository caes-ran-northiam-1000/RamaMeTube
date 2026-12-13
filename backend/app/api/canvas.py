from typing import Annotated

from fastapi import APIRouter, File, Form, Query, UploadFile, status
from fastapi.responses import RedirectResponse
from pydantic import BaseModel, Field

from app.dependencies import CurrentUser, DbSession
from app.services import canvas_service

router = APIRouter(tags=["Canvas"])


class ArtefactIn(BaseModel):
    kind: str = Field(pattern="^(note|memo|journal|checklist)$")
    title: str | None = Field(default=None, max_length=200)
    body: str | None = None           # stored as Markdown; sanitised on render
    timestamp_seconds: float | None = Field(default=None, ge=0)
    color: str | None = None
    tags: list[str] = []
    mood: str | None = None           # journal only
    items: list[dict] | None = None   # checklist only


class ArtefactPatchIn(BaseModel):
    title: str | None = None
    body: str | None = None
    timestamp_seconds: float | None = Field(default=None, ge=0)
    color: str | None = None
    tags: list[str] | None = None
    mood: str | None = None
    items: list[dict] | None = None


class OrderIn(BaseModel):
    artefact_ids: list[str]


@router.get("/videos/{video_id}/canvas")
def list_for_video(
    video_id: str,
    user: CurrentUser,
    db: DbSession,
    kind: Annotated[str | None, Query(pattern="^(note|memo|journal|checklist|photo_card)$")] = None,
):
    return canvas_service.list_for_video(db, user, video_id, kind=kind)


@router.post("/videos/{video_id}/canvas", status_code=status.HTTP_201_CREATED)
def create_artefact(video_id: str, body: ArtefactIn, user: CurrentUser, db: DbSession):
    return canvas_service.create(db, user, video_id, body.model_dump(exclude_unset=True))


@router.post("/videos/{video_id}/canvas/photocards", status_code=status.HTTP_201_CREATED)
async def create_photo_card(
    video_id: str,
    user: CurrentUser,
    db: DbSession,
    caption: Annotated[str | None, Form(max_length=200)] = None,
    frame_style: Annotated[str, Form(pattern="^(polaroid|film|plain|postcard)$")] = "plain",
    timestamp_seconds: Annotated[float | None, Form(ge=0)] = None,
    image: Annotated[UploadFile | None, File()] = None,
):
    # Either an uploaded image or a captured frame (timestamp_seconds), never both.
    return await canvas_service.create_photo_card(
        db, user, video_id, image=image, caption=caption,
        frame_style=frame_style, timestamp_seconds=timestamp_seconds,
    )


@router.put("/videos/{video_id}/canvas/order", status_code=status.HTTP_204_NO_CONTENT)
def save_order(video_id: str, body: OrderIn, user: CurrentUser, db: DbSession):
    canvas_service.save_order(db, user, video_id, body.artefact_ids)


@router.get("/videos/{video_id}/canvas/export")
def export_canvas(
    video_id: str,
    user: CurrentUser,
    db: DbSession,
    format: Annotated[str, Query(pattern="^(pdf|markdown)$")] = "markdown",
):
    return canvas_service.export_for_video(db, user, video_id, fmt=format)


# Declared before /canvas/{artefact_id} so "timeline" is not read as an id.
@router.get("/canvas/timeline")
def timeline(
    user: CurrentUser,
    db: DbSession,
    limit: Annotated[int, Query(ge=1, le=100)] = 50,
    cursor: str | None = None,
):
    return canvas_service.timeline(db, user, limit=limit, cursor=cursor)


@router.get("/canvas/{artefact_id}")
def get_artefact(artefact_id: str, user: CurrentUser, db: DbSession):
    return canvas_service.get(db, user, artefact_id)


@router.put("/canvas/{artefact_id}")
def update_artefact(artefact_id: str, body: ArtefactPatchIn, user: CurrentUser, db: DbSession):
    return canvas_service.update(db, user, artefact_id, body.model_dump(exclude_unset=True))


@router.delete("/canvas/{artefact_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_artefact(artefact_id: str, user: CurrentUser, db: DbSession):
    canvas_service.delete(db, user, artefact_id)


@router.get("/canvas/{artefact_id}/image")
def artefact_image(artefact_id: str, user: CurrentUser, db: DbSession):
    url = canvas_service.signed_image_url(db, user, artefact_id)
    return RedirectResponse(url, status_code=302)
