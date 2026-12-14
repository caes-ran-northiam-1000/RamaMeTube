from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.audit_log import AuditLog


def record(
    db: Session,
    action: str,
    *,
    user_id: UUID | None = None,
    device_id: UUID | None = None,
    ip: str | None = None,
) -> None:
    """Queue a security event. Never pass passwords, tokens, codes, or request bodies."""
    db.add(
        AuditLog(
            action=action,
            user_id=user_id,
            ip=ip,
            user_agent=None,
            meta={"device_id": str(device_id)} if device_id else {},
        )
    )


def recent_events(db: Session, user_id: UUID, limit: int = 50) -> dict:
    """Return safe, account-scoped event summaries; never expose IPs or event metadata."""
    rows = db.scalars(
        select(AuditLog)
        .where(AuditLog.user_id == user_id)
        .order_by(AuditLog.created_at.desc(), AuditLog.id.desc())
        .limit(limit)
    ).all()
    return {
        "items": [
            {
                "id": row.id,
                "action": row.action,
                "created_at": row.created_at.isoformat(),
            }
            for row in rows
        ]
    }
