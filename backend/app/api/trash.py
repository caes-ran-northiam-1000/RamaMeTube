from fastapi import APIRouter, status

from app.dependencies import CurrentUser, DbSession
from app.services import trash_service

router = APIRouter(tags=["Trash"])


@router.get("/trash")
def list_trash(user: CurrentUser, db: DbSession):
    return trash_service.list_deleted(db, user)


@router.delete("/trash", status_code=status.HTTP_202_ACCEPTED)
def empty_trash(user: CurrentUser, db: DbSession):
    # Purging deletes files from storage, so it runs as a Celery task.
    return trash_service.queue_empty(db, user)


@router.post("/trash/{video_id}/restore")
def restore(video_id: str, user: CurrentUser, db: DbSession):
    return trash_service.restore(db, user, video_id)


@router.delete("/trash/{video_id}", status_code=status.HTTP_202_ACCEPTED)
def purge_one(video_id: str, user: CurrentUser, db: DbSession):
    return trash_service.queue_purge(db, user, video_id)
