from typing import Annotated

from fastapi import APIRouter, Query

from app.dependencies import CurrentUser, DbSession
from app.services import feed_service

router = APIRouter(tags=["Feed"])


@router.get("/recommendations")
def recommendations(
    user: CurrentUser,
    db: DbSession,
    limit: Annotated[int, Query(ge=1, le=30)] = 12,
):
    """Personalised suggestions from the caller's own watch history and tags."""
    return feed_service.recommendations(db, user, limit=limit)


@router.get("/feed")
def feed(
    user: CurrentUser,
    db: DbSession,
    mode: Annotated[str, Query(pattern="^(shuffle|recent|favorites|unwatched)$")] = "shuffle",
    seed: Annotated[int | None, Query(ge=0)] = None,
    page: Annotated[int, Query(ge=1)] = 1,
):
    # Shuffle: the seed is fixed for a session, so later pages neither repeat nor skip.
    # Omitting the seed starts a new shuffle. The response returns the seed to reuse.
    return feed_service.page(db, user, mode=mode, seed=seed, page=page)
