from typing import Annotated

from fastapi import APIRouter, Header, Request, status
from pydantic import BaseModel, Field

from app.dependencies import CurrentUser, DbSession
from app.services import upload_service

router = APIRouter(tags=["Uploads"])


class UploadInitIn(BaseModel):
    filename: str = Field(min_length=1, max_length=255)
    size_bytes: int = Field(gt=0)
    content_sha256: str | None = None   # enables duplicate detection before upload


@router.post("/videos/upload/init", status_code=status.HTTP_201_CREATED)
def init_upload(body: UploadInitIn, user: CurrentUser, db: DbSession):
    # Checks extension, size limit and quota before any bytes are accepted.
    return upload_service.init_upload(db, user, body.filename, body.size_bytes, body.content_sha256)


@router.get("/videos/upload/{upload_id}")
def upload_status(upload_id: str, user: CurrentUser, db: DbSession):
    # The client uses this after a dropped connection to find the next missing chunk.
    return upload_service.get_status(db, user, upload_id)


@router.put("/videos/upload/{upload_id}", status_code=status.HTTP_204_NO_CONTENT)
async def put_chunk(
    upload_id: str,
    request: Request,
    user: CurrentUser,
    db: DbSession,
    chunk_index: Annotated[int, Header(alias="X-Chunk-Index", ge=0)],
    chunk_sha256: Annotated[str | None, Header(alias="X-Chunk-SHA256")] = None,
):
    # Raw body is one chunk. Re-sending the same index is a no-op, so retries are safe.
    data = await request.body()
    upload_service.store_chunk(db, user, upload_id, chunk_index, data, chunk_sha256)


@router.delete("/videos/upload/{upload_id}", status_code=status.HTTP_204_NO_CONTENT)
def abort_upload(upload_id: str, user: CurrentUser, db: DbSession):
    upload_service.abort(db, user, upload_id)


@router.post("/videos/upload/{upload_id}/done", status_code=status.HTTP_202_ACCEPTED)
def finish_upload(upload_id: str, user: CurrentUser, db: DbSession):
    # Assembles and verifies the chunks, then queues transcoding in Celery.
    return upload_service.finish(db, user, upload_id)
