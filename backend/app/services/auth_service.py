import uuid
from datetime import datetime, timedelta, timezone

import jwt
from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.config import get_settings
from app.core import totp
from app.core.errors import AppError, Conflict, Forbidden, NotFound, Unauthorized
from app.core.security import (
    create_access_token,
    hash_password,
    hash_token,
    new_opaque_token,
    password_needs_rehash,
    verify_password,
)
from app.models.device import Device
from app.models.user import User
from app.schemas.auth import DeviceOut, UserOut

MAX_FAILED_LOGINS = 5
LOCKOUT = timedelta(minutes=15)
CHALLENGE_TTL = timedelta(minutes=5)
MIN_PASSWORD_LENGTH = 12

# Compared against when the email is unknown, so response time does not reveal which emails exist.
_DUMMY_HASH = hash_password("not-a-real-password")


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _check_password_policy(password: str) -> None:
    if len(password) < MIN_PASSWORD_LENGTH:
        raise AppError(f"Password must be at least {MIN_PASSWORD_LENGTH} characters")


def _get_user_by_email(db: Session, email: str) -> User | None:
    # email is citext, so the lookup is case-insensitive.
    return db.scalar(select(User).where(User.email == email, User.deleted_at.is_(None)))


def register(db: Session, email: str, password: str, display_name: str | None) -> dict:
    if not get_settings().allow_registration:
        raise AppError("Registration is closed", details=None)
    _check_password_policy(password)
    if _get_user_by_email(db, email) is not None:
        raise Conflict("An account with this email already exists")

    user = User(email=email, password_hash=hash_password(password), display_name=display_name or "")
    db.add(user)
    db.commit()
    db.refresh(user)
    return serialize_user(user)


def _issue_session(db: Session, user: User, keep_signed_in: bool, device_name: str | None, ip: str | None = None) -> dict:
    refresh_raw = new_opaque_token()
    lifetime = timedelta(days=get_settings().refresh_token_days) if keep_signed_in else timedelta(days=1)

    device = Device(
        user_id=user.id,
        name=(device_name or "")[:120],
        refresh_token_hash=hash_token(refresh_raw),
        expires_at=_now() + lifetime,
    )
    db.add(device)
    user.last_login_at = _now()
    user.failed_logins = 0
    user.locked_until = None
    db.flush()
    from app.services.audit_service import record
    record(db, "login", user_id=user.id, device_id=device.id, ip=ip)

    db.commit()
    settings = get_settings()
    return {
        "access_token": create_access_token(str(user.id), str(device.id)),
        "refresh_token": refresh_raw,
        "expires_in": settings.access_token_minutes * 60,
        "token_type": "Bearer",
    }


def login(db: Session, email: str, password: str, keep_signed_in: bool, device_name: str | None, ip: str | None = None) -> dict:
    from app.services.audit_service import record

    user = _get_user_by_email(db, email)
    if user is None:
        verify_password(_DUMMY_HASH, password)
        record(db, "login_failed", ip=ip)
        db.commit()
        raise Unauthorized("Invalid email or password")

    if user.locked_until and user.locked_until > _now():
        record(db, "login_failed", user_id=user.id, ip=ip)
        db.commit()
        raise Unauthorized("Account temporarily locked. Try again later.")

    if not verify_password(user.password_hash, password):
        user.failed_logins += 1
        if user.failed_logins >= MAX_FAILED_LOGINS:
            user.locked_until = _now() + LOCKOUT
            user.failed_logins = 0
        record(db, "login_failed", user_id=user.id, ip=ip)
        db.commit()
        raise Unauthorized("Invalid email or password")

    if password_needs_rehash(user.password_hash):
        user.password_hash = hash_password(password)

    if user.totp_enabled:
        claims = {
            "sub": str(user.id),
            "typ": "2fa",
            "keep": keep_signed_in,
            "dn": device_name,
            "iat": _now(),
            "exp": _now() + CHALLENGE_TTL,
        }
        token = jwt.encode(claims, get_settings().jwt_secret, algorithm=get_settings().jwt_algorithm)
        db.commit()
        return {
            "two_factor_required": True,
            "challenge_token": token,
            "expires_in": int(CHALLENGE_TTL.total_seconds()),
        }

    return _issue_session(db, user, keep_signed_in, device_name, ip)


def development_login(db: Session, ip: str | None = None) -> dict:
    settings = get_settings()
    if settings.environment != "development" or not settings.enable_dev_login:
        raise NotFound()
    if not settings.dev_login_email:
        raise NotFound()

    user = _get_user_by_email(db, settings.dev_login_email)
    if user is None:
        raise Unauthorized("Configured development account is unavailable")
    if user.totp_enabled:
        raise Forbidden("Use regular sign-in for an account with two-factor authentication")
    return _issue_session(db, user, True, "RamaMeTube development", ip)


def complete_two_factor_login(db: Session, challenge_token: str, code: str, ip: str | None = None) -> dict:
    settings = get_settings()
    try:
        claims = jwt.decode(challenge_token, settings.jwt_secret, algorithms=[settings.jwt_algorithm])
    except jwt.PyJWTError as exc:
        raise Unauthorized("Login challenge expired. Start again.") from exc
    if claims.get("typ") != "2fa":
        raise Unauthorized("Invalid login challenge")

    user = db.get(User, uuid.UUID(claims["sub"]))
    if user is None or user.deleted_at is not None or not user.totp_enabled or user.totp_secret_enc is None:
        raise Unauthorized("Invalid login challenge")

    secret = totp.decrypt_secret(user.totp_secret_enc)
    if totp.verify_code(secret, code):
        pass
    else:
        index = totp.consume_recovery_code(code, list(user.recovery_codes))
        if index is None:
            from app.services.audit_service import record
            record(db, "login_failed", user_id=user.id, ip=ip)
            db.commit()
            raise Unauthorized("Invalid code")
        remaining = list(user.recovery_codes)
        del remaining[index]           # each recovery code works once
        user.recovery_codes = remaining

    return _issue_session(db, user, bool(claims.get("keep", True)), claims.get("dn"), ip)


def refresh(db: Session, refresh_token: str) -> dict:
    digest = hash_token(refresh_token)
    device = db.scalar(select(Device).where(Device.refresh_token_hash == digest))
    reused = False
    if device is None:
        device = db.scalar(select(Device).where(Device.previous_token_hash == digest))
        reused = device is not None

    if device is None or device.revoked_at is not None or device.expires_at <= _now():
        raise Unauthorized("Session expired. Log in again.")

    if reused:
        # An old refresh token was presented again: treat as theft and end this session.
        device.revoked_at = _now()
        from app.services.audit_service import record
        record(db, "refresh_token_reuse_blocked", user_id=device.user_id, device_id=device.id)
        db.commit()
        raise Unauthorized("Session revoked. Log in again.")

    new_raw = new_opaque_token()
    device.previous_token_hash = device.refresh_token_hash
    device.refresh_token_hash = hash_token(new_raw)
    device.last_seen_at = _now()

    user = db.get(User, device.user_id)
    if user is None or user.deleted_at is not None:
        raise Unauthorized("Account unavailable")
    db.commit()

    return {
        "access_token": create_access_token(str(user.id), str(device.id)),
        "refresh_token": new_raw,
        "expires_in": get_settings().access_token_minutes * 60,
        "token_type": "Bearer",
    }


def logout_device(db: Session, user: User, device_id: uuid.UUID) -> None:
    device = db.scalar(select(Device).where(Device.id == device_id, Device.user_id == user.id))
    if device is None:
        raise NotFound("Device not found")
    device.revoked_at = _now()
    from app.services.audit_service import record
    record(db, "device_signed_out", user_id=user.id, device_id=device.id)
    db.commit()


def serialize_user(user: User) -> dict:
    return UserOut.model_validate(user).model_dump(mode="json")


def update_profile(db: Session, user: User, data: dict) -> dict:
    if "display_name" in data and data["display_name"] is not None:
        user.display_name = data["display_name"]
    if "preferences" in data and data["preferences"] is not None:
        user.preferences = {**user.preferences, **data["preferences"]}
    db.commit()
    return serialize_user(user)


def change_password(
    db: Session,
    user: User,
    current_password: str,
    new_password: str,
    keep_device_id: uuid.UUID | None = None,
) -> None:
    if not verify_password(user.password_hash, current_password):
        raise Unauthorized("Current password is incorrect")
    _check_password_policy(new_password)

    user.password_hash = hash_password(new_password)
    query = update(Device).where(Device.user_id == user.id, Device.revoked_at.is_(None))
    if keep_device_id is not None:
        query = query.where(Device.id != keep_device_id)
    db.execute(query.values(revoked_at=_now()))
    from app.services.audit_service import record
    record(db, "password_changed", user_id=user.id, device_id=keep_device_id)
    db.commit()


def start_two_factor_setup(db: Session, user: User) -> dict:
    if user.totp_enabled:
        raise Conflict("Two-factor is already enabled")
    secret = totp.new_secret()
    user.totp_secret_enc = totp.encrypt_secret(secret)
    db.commit()
    return {
        "secret": secret,
        "otpauth_uri": totp.provisioning_uri(secret, user.email),
    }


def enable_two_factor(db: Session, user: User, code: str, device_id: uuid.UUID | None = None, ip: str | None = None) -> dict:
    if user.totp_enabled:
        raise Conflict("Two-factor is already enabled")
    if user.totp_secret_enc is None:
        raise AppError("Start two-factor setup first")

    secret = totp.decrypt_secret(user.totp_secret_enc)
    if not totp.verify_code(secret, code):
        raise Unauthorized("Invalid code")

    plain, hashes = totp.generate_recovery_codes()
    user.totp_enabled = True
    user.recovery_codes = hashes
    from app.services.audit_service import record
    record(db, "two_factor_enabled", user_id=user.id, device_id=device_id, ip=ip)
    db.commit()
    return {"recovery_codes": plain}


def disable_two_factor(db: Session, user: User, code: str, device_id: uuid.UUID | None = None, ip: str | None = None) -> None:
    if not user.totp_enabled or user.totp_secret_enc is None:
        raise AppError("Two-factor is not enabled")
    secret = totp.decrypt_secret(user.totp_secret_enc)
    if not totp.verify_code(secret, code):
        raise Unauthorized("Invalid code")

    user.totp_enabled = False
    user.totp_secret_enc = None
    user.recovery_codes = []
    from app.services.audit_service import record
    record(db, "two_factor_disabled", user_id=user.id, device_id=device_id, ip=ip)
    db.commit()


def list_devices(db: Session, user: User, current_device: Device | None = None) -> list[dict]:
    rows = db.scalars(
        select(Device)
        .where(Device.user_id == user.id, Device.revoked_at.is_(None), Device.expires_at > _now())
        .order_by(Device.last_seen_at.desc())
    ).all()
    return [
        {
            **DeviceOut(
                id=str(d.id),
                name=d.name,
                user_agent=d.user_agent,
                ip=str(d.ip) if d.ip else None,
                created_at=d.created_at,
                last_seen_at=d.last_seen_at,
                expires_at=d.expires_at,
            ).model_dump(mode="json"),
            "current": current_device is not None and d.id == current_device.id,
        }
        for d in rows
    ]


def revoke_device(db: Session, user: User, device_id: str | uuid.UUID) -> None:
    try:
        parsed = uuid.UUID(str(device_id))
    except (TypeError, ValueError, AttributeError) as exc:
        raise NotFound("Device not found") from exc
    logout_device(db, user, parsed)


def logout_current_device(db: Session, user: User, device: Device) -> None:
    """Revoke only the device associated with the current access token."""
    if device.user_id != user.id:
        raise NotFound("Device not found")
    device.revoked_at = _now()
    from app.services.audit_service import record
    record(db, "logout", user_id=user.id, device_id=device.id)
    db.commit()


def revoke_all_devices(db: Session, user: User) -> None:
    db.execute(
        update(Device)
        .where(Device.user_id == user.id, Device.revoked_at.is_(None))
        .values(revoked_at=_now())
    )
    from app.services.audit_service import record
    record(db, "all_devices_signed_out", user_id=user.id)
    db.commit()


def queue_account_delete(db: Session, user: User, password: str, code: str | None, device_id: uuid.UUID | None = None, ip: str | None = None) -> dict:
    if not verify_password(user.password_hash, password):
        raise Unauthorized("Password is incorrect")
    if user.totp_enabled:
        if not code or user.totp_secret_enc is None:
            raise Unauthorized("Two-factor code required")
        if not totp.verify_code(totp.decrypt_secret(user.totp_secret_enc), code):
            raise Unauthorized("Invalid code")

    # Soft-delete now: the account can no longer log in. The worker removes the rows and files.
    user.deleted_at = _now()
    db.execute(
        update(Device)
        .where(Device.user_id == user.id, Device.revoked_at.is_(None))
        .values(revoked_at=_now())
    )
    from app.services.audit_service import record
    record(db, "account_delete_queued", user_id=user.id, device_id=device_id, ip=ip)
    db.commit()

    from workers.celery_app import celery_app  # imported here so the API does not load Celery at startup

    celery_app.send_task("workers.trash_purge.purge_account", args=[str(user.id)])
    return {"status": "queued"}
