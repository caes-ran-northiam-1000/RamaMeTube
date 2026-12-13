from typing import Annotated

from fastapi import APIRouter, Depends, Header, Request, Response, status
from pydantic import BaseModel, Field

from app.core.rate_limit import rate_limit
from app.core.request import get_client_ip
from app.core.security import hash_token
from app.dependencies import CurrentDevice, CurrentUser, DbSession
from app.services import share_service, stream_service

router = APIRouter(tags=["Sharing"])
share_unlock_limit = Depends(
    rate_limit(
        "auth",
        key_suffix=lambda request: hash_token(request.path_params["token"]),
    )
)


class ShareCreateIn(BaseModel):
    expires_in_days: int | None = Field(default=7, ge=1, le=365)  # None = never
    password: str | None = Field(default=None, min_length=4, max_length=128)
    allow_download: bool = False
    include_notes: bool = False


class UnlockIn(BaseModel):
    password: str


# ----- Owner -----------------------------------------------------------------

@router.get("/videos/{video_id}/shares")
def list_shares(video_id: str, user: CurrentUser, db: DbSession):
    return share_service.list_for_video(db, user, video_id)


@router.post("/videos/{video_id}/shares", status_code=status.HTTP_201_CREATED)
def create_share(
    video_id: str,
    body: ShareCreateIn,
    user: CurrentUser,
    device: CurrentDevice,
    db: DbSession,
    request: Request,
):
    # Returns the token once; only a hash is stored.
    return share_service.create(
        db, user, video_id, body.model_dump(), device.id, get_client_ip(request)
    )


@router.delete("/shares/{share_id}", status_code=status.HTTP_204_NO_CONTENT)
def revoke_share(
    share_id: str, user: CurrentUser, device: CurrentDevice, db: DbSession, request: Request
):
    share_service.revoke(db, user, share_id, device.id, get_client_ip(request))


# ----- Public (no login) -----------------------------------------------------

@router.get("/s/{token}")
def public_share(token: str, db: DbSession, response: Response):
    response.headers["X-Robots-Tag"] = "noindex, nofollow"
    response.headers["Cache-Control"] = "private, no-store"
    return share_service.public_view(db, token)


@router.post("/s/{token}/unlock", dependencies=[share_unlock_limit])
def unlock_share(token: str, body: UnlockIn, db: DbSession, response: Response):
    response.headers["X-Robots-Tag"] = "noindex, nofollow"
    response.headers["Cache-Control"] = "private, no-store"
    return share_service.unlock(db, token, body.password)


@router.get("/s/{token}/stream")
def public_stream(
    token: str,
    db: DbSession,
    response: Response,
    x_share_unlock: Annotated[str | None, Header(alias="X-Share-Unlock")] = None,
):
    response.headers["X-Robots-Tag"] = "noindex, nofollow"
    response.headers["Cache-Control"] = "private, no-store"
    return stream_service.share_stream_info(db, token, x_share_unlock)
