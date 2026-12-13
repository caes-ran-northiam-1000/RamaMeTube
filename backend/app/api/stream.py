from typing import Annotated

from fastapi import APIRouter, Query
from fastapi.responses import RedirectResponse

from app.dependencies import CurrentUser, DbSession
from app.services import stream_service

router = APIRouter(tags=["Stream"])


@router.get("/videos/{video_id}/stream")
def playback_info(video_id: str, user: CurrentUser, db: DbSession):
    # Returns a short-lived signed URL for the HLS master playlist.
    return stream_service.playback_info(db, user, video_id)


@router.get("/videos/{video_id}/hls/master.m3u8")
def hls_master(video_id: str, token: Annotated[str, Query()], db: DbSession):
    # The signed token replaces the bearer header, because players fetch these
    # URLs directly. The token is bound to this video and expires quickly.
    return stream_service.serve_master_playlist(db, video_id, token)


@router.get("/videos/{video_id}/hls/{rendition}/index.m3u8")
def hls_rendition(
    video_id: str,
    rendition: str,
    token: Annotated[str, Query()],
    db: DbSession,
):
    return stream_service.serve_rendition_playlist(db, video_id, rendition, token)


@router.get("/videos/{video_id}/thumb")
def thumbnail(video_id: str, user: CurrentUser, db: DbSession):
    url = stream_service.signed_thumb_url(db, user, video_id)
    return RedirectResponse(url, status_code=302)


@router.get("/videos/{video_id}/preview")
def hover_preview(video_id: str, user: CurrentUser, db: DbSession):
    url = stream_service.signed_preview_url(db, user, video_id)
    return RedirectResponse(url, status_code=302)
