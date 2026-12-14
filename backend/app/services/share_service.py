import uuid
from datetime import UTC, datetime, timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import get_settings
from app.core.errors import NotFound, Unauthorized
from app.core.permissions import get_owned
from app.core.security import (
    hash_password,
    hash_token,
    new_opaque_token,
    sign_stream_token,
    verify_password,
    verify_stream_token,
)
from app.models.share_link import ShareLink
from app.models.user import User
from app.models.video import Video
from app.storage import paths
from app.storage.base import get_storage

UNLOCK_TTL_SECONDS = 3600


def _now() -> datetime:
    return datetime.now(UTC)


def _lookup(db: Session, token: str) -> ShareLink:
    share = db.scalar(select(ShareLink).where(ShareLink.token_hash == hash_token(token)))
    # One generic error for unknown, revoked and expired links, so they cannot be told apart.
    if share is None or not share.is_usable:
        raise NotFound("This link is not available")
    return share


def _video_for(db: Session, share: ShareLink) -> Video:
    video = db.get(Video, share.video_id)
    if video is None or video.user_id != share.user_id or video.deleted_at is not None:
        raise NotFound("This link is not available")
    return video


def list_for_video(db: Session, user: User, video_id: str) -> dict:
    video = get_owned(db, Video, user, video_id)
    rows = db.scalars(
        select(ShareLink)
        .where(ShareLink.video_id == video.id, ShareLink.user_id == user.id)
        .order_by(ShareLink.created_at.desc())
    ).all()
    return {
        "items": [
            {
                "id": str(s.id),
                "requires_password": s.password_hash is not None,
                "allow_download": s.allow_download,
                "include_notes": s.include_notes,
                "expires_at": s.expires_at.isoformat() if s.expires_at else None,
                "revoked": s.revoked_at is not None,
                "access_count": s.access_count,
                "last_accessed_at": s.last_accessed_at.isoformat() if s.last_accessed_at else None,
            }
            for s in rows
        ]
    }


def create(
    db: Session,
    user: User,
    video_id: str,
    data: dict,
    device_id: uuid.UUID | None = None,
    ip: str | None = None,
) -> dict:
    video = get_owned(db, Video, user, video_id)
    raw = new_opaque_token(24)
    days = data.get("expires_in_days")

    share = ShareLink(
        user_id=user.id,
        video_id=video.id,
        token_hash=hash_token(raw),
        password_hash=hash_password(data["password"]) if data.get("password") else None,
        allow_download=bool(data.get("allow_download")),
        include_notes=bool(data.get("include_notes")),
        expires_at=_now() + timedelta(days=days) if days else None,
    )
    db.add(share)
    from app.services.audit_service import record
    record(db, "share_created", user_id=user.id, device_id=device_id, ip=ip)
    db.commit()

    # The raw token is returned only here. Only its hash is stored.
    return {
        "id": str(share.id),
        "url": f"{get_settings().public_base_url}/s/{raw}",
        "expires_at": share.expires_at.isoformat() if share.expires_at else None,
    }


def revoke(
    db: Session,
    user: User,
    share_id: str,
    device_id: uuid.UUID | None = None,
    ip: str | None = None,
) -> None:
    try:
        sid = uuid.UUID(share_id)
    except ValueError as exc:
        raise NotFound("Share link not found") from exc
    share = db.scalar(select(ShareLink).where(ShareLink.id == sid, ShareLink.user_id == user.id))
    if share is None:
        raise NotFound("Share link not found")
    share.revoked_at = _now()
    from app.services.audit_service import record
    record(db, "share_revoked", user_id=user.id, device_id=device_id, ip=ip)
    db.commit()


def public_view(db: Session, token: str) -> dict:
    share = _lookup(db, token)
    video = _video_for(db, share)

    share.access_count += 1
    share.last_accessed_at = _now()
    db.commit()

    owner = db.get(User, video.user_id)
    if owner is None:
        raise NotFound("This link is not available")
    return {
        "title": video.title,
        "duration_seconds": float(video.duration_seconds) if video.duration_seconds else None,
        "requires_password": share.password_hash is not None,
        "allow_download": share.allow_download,
        "include_notes": share.include_notes,
        "thumb_url": get_storage().presigned_url(
            paths.thumb_key(owner.public_id, video.public_id),
            get_settings().signed_url_ttl_seconds,
        ),
        "stream_path": f"/s/{token}/stream",
    }


def unlock(db: Session, token: str, password: str) -> dict:
    share = _lookup(db, token)
    if share.password_hash is None:
        return {"unlock_token": None, "expires_in": 0}
    if not verify_password(share.password_hash, password):
        raise Unauthorized("Wrong password")
    return {
        "unlock_token": sign_stream_token(f"share:{share.id}", ttl_seconds=UNLOCK_TTL_SECONDS),
        "expires_in": UNLOCK_TTL_SECONDS,
    }


def require_access(db: Session, token: str, unlock_token: str | None) -> tuple[ShareLink, Video]:
    share = _lookup(db, token)
    video = _video_for(db, share)
    if share.password_hash is not None:
        if not unlock_token or not verify_stream_token(unlock_token, f"share:{share.id}"):
            raise Unauthorized("Password required")
    return share, video
