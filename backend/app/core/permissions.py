import uuid
from typing import TypeVar

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.errors import NotFound
from app.models.user import User

T = TypeVar("T")


def get_owned(
    db: Session,
    model: type[T],
    user: User,
    public_id: str,
    *,
    include_deleted: bool = False,
) -> T:
    """Fetch a public-id row owned by the current user; foreign rows return the same 404."""
    stmt = select(model).where(model.public_id == public_id, model.user_id == user.id)
    if not include_deleted and hasattr(model, "deleted_at"):
        stmt = stmt.where(model.deleted_at.is_(None))
    row = db.scalar(stmt)
    if row is None:
        raise NotFound(f"{model.__name__} not found")
    return row


def get_owned_by_id(
    db: Session,
    model: type[T],
    user: User,
    object_id: str,
    *,
    include_deleted: bool = False,
) -> T:
    """Fetch a UUID-id row owned by the user, returning 404 for invalid/foreign ids."""
    try:
        parsed_id = uuid.UUID(str(object_id))
    except (TypeError, ValueError, AttributeError) as exc:
        raise NotFound(f"{model.__name__} not found") from exc
    stmt = select(model).where(model.id == parsed_id, model.user_id == user.id)
    if not include_deleted and hasattr(model, "deleted_at"):
        stmt = stmt.where(model.deleted_at.is_(None))
    row = db.scalar(stmt)
    if row is None:
        raise NotFound(f"{model.__name__} not found")
    return row


def require_admin(user: User) -> None:
    if not user.is_admin:
        from app.core.errors import Forbidden

        raise Forbidden("Administrator access required")
