from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Query, status
from pydantic import BaseModel

from app.dependencies import CurrentUser, DbSession
from app.services import history_service

router = APIRouter(tags=["History"])


class HistorySettingsPatch(BaseModel):
    watch_paused: bool | None = None
    search_paused: bool | None = None
    retention_months: Literal[3, 18, 36] | None = None


@router.get("/history/settings")
def get_settings(user: CurrentUser, db: DbSession):
    return history_service.get_settings(db, user)


@router.patch("/history/settings")
def update_settings(body: HistorySettingsPatch, user: CurrentUser, db: DbSession):
    return history_service.update_settings(
        db, user, body.model_dump(exclude_unset=True)
    )


@router.get("/history/watch")
def watch_history(
    user: CurrentUser,
    db: DbSession,
    q: Annotated[str | None, Query(max_length=200)] = None,
):
    return history_service.list_watch_history(db, user, q)


@router.delete("/history/watch", status_code=status.HTTP_204_NO_CONTENT)
def clear_watch_history(user: CurrentUser, db: DbSession):
    history_service.remove_watch_history(db, user)


@router.delete("/history/watch/{video_id}", status_code=status.HTTP_204_NO_CONTENT)
def remove_watch_history_item(video_id: str, user: CurrentUser, db: DbSession):
    history_service.remove_watch_history(db, user, video_id)


@router.get("/history/search")
def search_history(user: CurrentUser, db: DbSession):
    return history_service.list_search_history(db, user)


@router.delete("/history/search", status_code=status.HTTP_204_NO_CONTENT)
def clear_search_history(user: CurrentUser, db: DbSession):
    history_service.remove_search_history(db, user)


@router.delete("/history/search/{history_id}", status_code=status.HTTP_204_NO_CONTENT)
def remove_search_history_item(history_id: UUID, user: CurrentUser, db: DbSession):
    history_service.remove_search_history(db, user, history_id)
