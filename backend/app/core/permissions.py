import uuid

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.errors import NotFound
from app.models.user import User


def get_owned[T](
    db: Session,
    model: type[T],
    user: User,
    public_id: str,
    *,
    include_deleted: bool = False,
) -> T:
    """Fetch a public-id row owned by the current user; foreign rows return the same 404."""
    stmt = select(model).where(  # type: ignore[attr-defined]
        model.public_id == public_id,  # type: ignore[attr-defined]
        model.user_id == user.id,  # type: ignore[attr-defined]
    )
    if not include_deleted and hasattr(model, "deleted_at"):
        stmt = stmt.where(model.deleted_at.is_(None))  # type: ignore[attr-defined]
    row = db.scalar(stmt)
    if row is None:
        raise NotFound(f"{model.__name__} not found")
    return row


def get_owned_by_id[T](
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
    stmt = select(model).where(  # type: ignore[attr-defined]
        model.id == parsed_id,  # type: ignore[attr-defined]
        model.user_id == user.id,  # type: ignore[attr-defined]
    )
    if not include_deleted and hasattr(model, "deleted_at"):
        stmt = stmt.where(model.deleted_at.is_(None))  # type: ignore[attr-defined]
    row = db.scalar(stmt)
    if row is None:
        raise NotFound(f"{model.__name__} not found")
    return row


def require_admin(user: User) -> None:
    if not user.is_admin:
        from app.core.errors import Forbidden

        raise Forbidden("Administrator access required")
