from fastapi import APIRouter, status
from pydantic import BaseModel, Field

from app.dependencies import CurrentUser, DbSession
from app.services import collection_service

router = APIRouter(tags=["Collections"])


class CollectionIn(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    description: str = Field(default="", max_length=2000)
    kind: str = Field(default="manual", pattern="^(manual|smart)$")
    sort_mode: str = Field(default="manual", pattern="^(manual|newest)$")
    rules: dict | None = None  # Smart collections only.


class CollectionPatchIn(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=120)
    description: str | None = Field(default=None, max_length=2000)
    sort_mode: str | None = Field(default=None, pattern="^(manual|newest)$")
    sort_order: int | None = Field(default=None, ge=0)
    rules: dict | None = None


class VideoMembershipIn(BaseModel):
    video_ids: list[str]              # full ordered list; the server replaces the membership
    add: list[str] = []
    remove: list[str] = []


@router.get("/collections")
def list_collections(user: CurrentUser, db: DbSession):
    return collection_service.list_for_user(db, user)


@router.post("/collections", status_code=status.HTTP_201_CREATED)
def create_collection(body: CollectionIn, user: CurrentUser, db: DbSession):
    return collection_service.create(
        db, user, body.name, body.kind, body.rules, body.description, body.sort_mode
    )


@router.get("/collections/{collection_id}")
def get_collection(collection_id: str, user: CurrentUser, db: DbSession):
    return collection_service.get_with_videos(db, user, collection_id)


@router.patch("/collections/{collection_id}")
def patch_collection(collection_id: str, body: CollectionPatchIn, user: CurrentUser, db: DbSession):
    return collection_service.update(db, user, collection_id, body.model_dump(exclude_unset=True))


@router.delete("/collections/{collection_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_collection(collection_id: str, user: CurrentUser, db: DbSession):
    # Deletes the collection only. The videos are untouched.
    collection_service.delete(db, user, collection_id)


@router.put("/collections/{collection_id}/videos")
def set_videos(collection_id: str, body: VideoMembershipIn, user: CurrentUser, db: DbSession):
    return collection_service.set_members(
        db, user, collection_id, body.video_ids, add=body.add, remove=body.remove
    )
