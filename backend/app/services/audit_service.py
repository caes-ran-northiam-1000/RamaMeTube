from uuid import UUID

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
