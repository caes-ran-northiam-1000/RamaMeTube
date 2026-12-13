from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models.user import User
from app.models.video import Video


def groups_for_user(db: Session, user: User) -> dict:
    hashes = db.execute(
        select(Video.content_hash)
        .where(
            Video.user_id == user.id,
            Video.deleted_at.is_(None),
            Video.content_hash.is_not(None),
        )
        .group_by(Video.content_hash)
        .having(func.count() > 1)
    ).scalars().all()

    groups = []
    for digest in hashes:
        videos = db.scalars(
            select(Video)
            .where(
                Video.user_id == user.id,
                Video.deleted_at.is_(None),
                Video.content_hash == digest,
            )
            .order_by(Video.created_at)
        ).all()
        groups.append(
            {
                "content_hash": digest,
                "videos": [
                    {
                        "video_id": v.public_id,
                        "title": v.title,
                        "size_bytes": v.size_bytes,
                        "created_at": v.created_at.isoformat(),
                    }
                    for v in videos
                ],
            }
        )
    return {"groups": groups}
