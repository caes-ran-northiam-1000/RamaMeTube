import uuid
from collections.abc import Iterator
from datetime import datetime, timezone
from typing import Annotated

from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.security import decode_access_token
from app.db.session import SessionLocal
from app.models.device import Device
from app.models.user import User

bearer_scheme = HTTPBearer(auto_error=False)


def get_db() -> Iterator[Session]:
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


DbSession = Annotated[Session, Depends(get_db)]


def _unauthorized() -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Not authenticated",
        headers={"WWW-Authenticate": "Bearer"},
    )


def get_current_session(
    db: DbSession,
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer_scheme)],
) -> tuple[User, Device]:
    if credentials is None or credentials.scheme.lower() != "bearer":
        raise _unauthorized()
    try:
        payload = decode_access_token(credentials.credentials)
        user_id = uuid.UUID(payload["sub"])
        device_id = uuid.UUID(payload["did"])
    except (ValueError, KeyError, TypeError, AttributeError):
        raise _unauthorized() from None

    now = datetime.now(timezone.utc)
    user = db.scalar(select(User).where(User.id == user_id, User.deleted_at.is_(None)))
    device = db.scalar(
        select(Device).where(
            Device.id == device_id,
            Device.user_id == user_id,
            Device.revoked_at.is_(None),
            Device.expires_at > now,
        )
    )
    if user is None or device is None:
        raise _unauthorized()
    device.last_seen_at = now
    return user, device


def get_current_user(session: Annotated[tuple[User, Device], Depends(get_current_session)]) -> User:
    return session[0]


def get_current_device(session: Annotated[tuple[User, Device], Depends(get_current_session)]) -> Device:
    return session[1]


CurrentUser = Annotated[User, Depends(get_current_user)]
CurrentDevice = Annotated[Device, Depends(get_current_device)]
