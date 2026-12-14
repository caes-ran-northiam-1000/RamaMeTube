from fastapi import Response
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import get_settings
from app.core.errors import AppError, NotFound, Unauthorized
from app.core.permissions import get_owned
from app.core.security import sign_stream_token, verify_stream_token
from app.models.user import User
from app.models.video import Video, VideoRendition, VideoStatus
from app.models.watch_state import WatchState
from app.services import share_service
from app.storage import paths
from app.storage.base import get_storage

PLAYLIST_TYPE = "application/vnd.apple.mpegurl"


def _ready_video(db: Session, public_id: str) -> Video:
    video = db.scalar(select(Video).where(Video.public_id == public_id, Video.deleted_at.is_(None)))
    if video is None:
        raise NotFound("Video not found")
    if video.status != VideoStatus.ready:
        raise AppError(f"Video is {video.status.value}", details={"status": video.status.value})
    return video


def _renditions(db: Session, video: Video) -> list[VideoRendition]:
    return list(
        db.scalars(
            select(VideoRendition)
            .where(VideoRendition.video_id == video.id)
            .order_by(VideoRendition.height)
        ).all()
    )


def playback_info(db: Session, user: User, video_id: str) -> dict:
    video = get_owned(db, Video, user, video_id)
    if video.status != VideoStatus.ready:
        raise AppError(f"Video is {video.status.value}", details={"status": video.status.value})

    token = sign_stream_token(video.public_id)
    resume = db.scalar(
        select(WatchState.position_seconds).where(
            WatchState.user_id == user.id, WatchState.video_id == video.id
        )
    )
    return {
        "master_url": f"/videos/{video.public_id}/hls/master.m3u8?token={token}",
        "token_expires_in": get_settings().signed_url_ttl_seconds,
        "duration_seconds": float(video.duration_seconds) if video.duration_seconds else None,
        "resume_seconds": float(resume) if resume is not None else 0.0,
        "renditions": [r.name for r in _renditions(db, video)],
    }


def serve_master_playlist(db: Session, public_id: str, token: str) -> Response:
    if not verify_stream_token(token, public_id):
        raise Unauthorized("Stream link expired or invalid")

    video = _ready_video(db, public_id)
    lines = ["#EXTM3U", "#EXT-X-VERSION:3"]
    for rendition in _renditions(db, video):
        bandwidth = (rendition.bitrate_kbps or 1000) * 1000
        lines.append(
            f"#EXT-X-STREAM-INF:BANDWIDTH={bandwidth},RESOLUTION={rendition.width}x{rendition.height}"
        )
        # Relative URL: resolves against the master playlist's own path.
        lines.append(f"{rendition.name}/index.m3u8?token={token}")

    return Response(content="\n".join(lines) + "\n", media_type=PLAYLIST_TYPE)


def serve_rendition_playlist(db: Session, public_id: str, rendition: str, token: str) -> Response:
    if not verify_stream_token(token, public_id):
        raise Unauthorized("Stream link expired or invalid")

    settings = get_settings()
    if rendition not in settings.transcode_profiles:
        raise NotFound("Rendition not found")

    video = _ready_video(db, public_id)
    storage = get_storage()

    owner_public_id = _owner_public_id(db, video)
    playlist_key = paths.rendition_playlist_key(owner_public_id, video.public_id, rendition)
    try:
        text = storage.read_text(playlist_key)
    except FileNotFoundError as exc:
        raise NotFound("Rendition not found") from exc

    out: list[str] = []
    for line in text.splitlines():
        if line and not line.startswith("#"):
            # Each segment is replaced by its own short-lived signed storage URL.
            segment_key = paths.rendition_dir(owner_public_id, video.public_id, rendition) + line
            out.append(storage.presigned_url(segment_key, settings.signed_url_ttl_seconds))
        else:
            out.append(line)
    return Response(content="\n".join(out) + "\n", media_type=PLAYLIST_TYPE)


def _owner_public_id(db: Session, video: Video) -> str:
    from app.models.user import User as UserModel
    owner = db.get(UserModel, video.user_id)
    if owner is None:
        raise NotFound("Video owner not found")
    return owner.public_id


def signed_thumb_url(
    db: Session, user: User, video_id: str, *, already_owned: Video | None = None
) -> str:
    # Feed queries already scope every row to user.id; re-use that row to avoid
    # a second ownership query for every card. Normal route calls still verify ownership.
    video = already_owned or get_owned(db, Video, user, video_id)
    if video.user_id != user.id or video.public_id != video_id:
        raise NotFound("Video not found")
    return get_storage().presigned_url(
        paths.thumb_key(user.public_id, video.public_id), get_settings().signed_url_ttl_seconds
    )


def signed_preview_url(db: Session, user: User, video_id: str) -> str:
    video = get_owned(db, Video, user, video_id)
    return get_storage().presigned_url(
        paths.preview_key(user.public_id, video.public_id), get_settings().signed_url_ttl_seconds
    )


def share_stream_info(db: Session, token: str, unlock_token: str | None) -> dict:
    share, video = share_service.require_access(db, token, unlock_token)
    _ = share  # access recorded by public_view
    stream_token = sign_stream_token(video.public_id)
    return {
        "master_url": f"/videos/{video.public_id}/hls/master.m3u8?token={stream_token}",
        "token_expires_in": get_settings().signed_url_ttl_seconds,
        "duration_seconds": float(video.duration_seconds) if video.duration_seconds else None,
        "allow_download": share.allow_download,
    }
