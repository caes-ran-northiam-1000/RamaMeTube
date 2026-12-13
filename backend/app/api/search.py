from typing import Annotated

from fastapi import APIRouter, Query

from app.dependencies import CurrentUser, DbSession
from app.services import history_service, search_service

router = APIRouter(tags=["Search"])


@router.get("/search")
def search(
    user: CurrentUser,
    db: DbSession,
    q: Annotated[str, Query(min_length=1, max_length=200)],
    scope: Annotated[
        str,
        Query(pattern="^(all|titles|tags|notes|journal|transcripts)$"),
    ] = "all",
    limit: Annotated[int, Query(ge=1, le=50)] = 20,
):
    # Always scoped to the caller's own rows in the service layer.
    query = q.strip()
    result = search_service.search(db, user, query, scope=scope, limit=limit)
    history_service.record_search(db, user, query)
    return result
