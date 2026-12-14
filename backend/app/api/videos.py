from typing import Annotated

from fastapi import APIRouter, Query, status
from fastapi.responses import Response
from pydantic import BaseModel, Field
from sqlalchemy import func, select

from app.core.permissions import get_owned
from app.dependencies import CurrentUser, DbSession
from app.models.transcript import TranscriptSegment
from app.models.video import Video
from app.services import duplicate_service, trash_service, video_service

router = APIRouter(tags=["Videos"])


class VideoPatchIn(BaseModel):
    title: str | None = Field(default=None, max_length=255)
    folder_path: str | None = Field(default=None, max_length=1024)
    is_favorite: bool | None = None
    watch_later: bool | None = None
    tags: list[str] | None = None


class BulkVideoPatchIn(BaseModel):
    video_ids: list[str] = Field(min_length=1, max_length=100)
    folder_path: str | None = Field(default=None, max_length=1024)
    is_favorite: bool | None = None
    watch_later: bool | None = None
    tags: list[str] | None = Field(default=None, max_length=30)


class ProgressIn(BaseModel):
    position_seconds: float = Field(ge=0)
    duration_seconds: float | None = Field(default=None, ge=0)


@router.get("/videos")
def list_videos(
    user: CurrentUser,
    db: DbSession,
    mode: Annotated[str, Query(pattern="^(recent|favorites|watch_later|unwatched|folders|all)$")] = "all",
    folder: str | None = None,
    limit: Annotated[int, Query(ge=1, le=100)] = 20,
    cursor: str | None = None,
):
    return video_service.list_videos(db, user, mode=mode, folder=folder, limit=limit, cursor=cursor)


@router.patch("/videos/bulk")
def bulk_update_videos(body: BulkVideoPatchIn, user: CurrentUser, db: DbSession):
    changes = body.model_dump(exclude={"video_ids"}, exclude_unset=True)
    if not changes:
        from app.core.errors import AppError
        raise AppError("Choose at least one bulk action")
    return video_service.bulk_update_videos(db, user, body.video_ids, changes)


# Declared before /videos/{video_id} so literal routes are not read as ids.
@router.get("/videos/duplicates")
def duplicates(user: CurrentUser, db: DbSession):
    return duplicate_service.groups_for_user(db, user)


@router.get("/videos/{video_id}")
def get_video(video_id: str, user: CurrentUser, db: DbSession):
    return video_service.get_video(db, user, video_id)


@router.get("/videos/{video_id}/transcript")
def get_transcript(
    video_id: str,
    user: CurrentUser,
    db: DbSession,
    q: Annotated[str | None, Query(max_length=100)] = None,
    limit: Annotated[int, Query(ge=1, le=200)] = 100,
    offset: Annotated[int, Query(ge=0)] = 0,
):
    video = get_owned(db, Video, user, video_id)
    stmt = select(TranscriptSegment).where(TranscriptSegment.video_id == video.id)
    term = q.strip() if q else ""
    if term:
        stmt = stmt.where(
            TranscriptSegment.search.op("@@")(func.websearch_to_tsquery("simple", term))
        )

    total = db.scalar(select(func.count()).select_from(stmt.subquery())) or 0
    segments = db.scalars(
        stmt.order_by(TranscriptSegment.start_seconds, TranscriptSegment.id)
        .offset(offset)
        .limit(limit)
    ).all()
    return {
        "items": [
            {
                "id": segment.id,
                "language": segment.language,
                "start_seconds": float(segment.start_seconds),
                "end_seconds": float(segment.end_seconds),
                "text": segment.text,
            }
            for segment in segments
        ],
        "total": total,
    }


@router.get("/videos/{video_id}/chapters")
def suggested_chapters(video_id: str, user: CurrentUser, db: DbSession):
    from app.services.transcript_service import suggest_chapters
    return suggest_chapters(db, user, video_id)


@router.get("/videos/{video_id}/tag-suggestions")
def video_tag_suggestions(video_id: str, user: CurrentUser, db: DbSession):
    return video_service.suggest_tags(db, user, video_id)


@router.patch("/videos/{video_id}")
def patch_video(video_id: str, body: VideoPatchIn, user: CurrentUser, db: DbSession):
    return video_service.update_video(db, user, video_id, body.model_dump(exclude_unset=True))


@router.delete("/videos/{video_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_video(video_id: str, user: CurrentUser, db: DbSession):
    # Soft delete: moves to trash for TRASH_RETENTION_DAYS.
    trash_service.move_to_trash(db, user, video_id)


@router.get("/videos/{video_id}/frame")
def capture_frame(
    video_id: str,
    user: CurrentUser,
    db: DbSession,
    t: Annotated[float, Query(ge=0)],
):
    # Returns a JPEG of the frame at t seconds, for photo cards.
    return Response(
        content=video_service.capture_frame(db, user, video_id, t),
        media_type="image/jpeg",
    )


@router.put("/videos/{video_id}/progress", status_code=status.HTTP_204_NO_CONTENT)
def save_progress(video_id: str, body: ProgressIn, user: CurrentUser, db: DbSession):
    video_service.save_progress(db, user, video_id, body.position_seconds, body.duration_seconds)


@router.post("/videos/{video_id}/retry", status_code=status.HTTP_202_ACCEPTED)
def retry_processing(video_id: str, user: CurrentUser, db: DbSession):
    return video_service.requeue_processing(db, user, video_id)


@router.get("/tags")
def list_tags(user: CurrentUser, db: DbSession):
    return video_service.tags_with_counts(db, user)
