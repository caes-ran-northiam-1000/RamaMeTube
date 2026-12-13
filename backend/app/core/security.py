import hashlib
import hmac
import secrets
import time
from datetime import datetime, timedelta, timezone

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError, VerifyMismatchError

from app.config import get_settings

# argon2id with the library's defaults (security.md: argon2id, never plain text).
_hasher = PasswordHasher()


# --- Passwords ---------------------------------------------------------------

def hash_password(password: str) -> str:
    return _hasher.hash(password)


def verify_password(password_hash: str, password: str) -> bool:
    try:
        return _hasher.verify(password_hash, password)
    except (VerifyMismatchError, VerificationError, InvalidHashError):
        return False


def password_needs_rehash(password_hash: str) -> bool:
    # Call after a successful login; if True, store hash_password(password) instead.
    return _hasher.check_needs_rehash(password_hash)


# --- Opaque tokens (refresh tokens, share links, recovery codes) -------------

def new_opaque_token(nbytes: int = 32) -> str:
    return secrets.token_urlsafe(nbytes)


def hash_token(raw: str) -> str:
    # Only this digest is stored. A database leak does not reveal usable tokens.
    return hashlib.sha256(raw.encode()).hexdigest()


# --- Access tokens (JWT) -----------------------------------------------------

def create_access_token(user_id: str, device_id: str) -> str:
    settings = get_settings()
    now = datetime.now(timezone.utc)
    payload = {
        "sub": user_id,
        "did": device_id,        # lets get_current_user reject revoked devices
        "typ": "access",
        "iat": now,
        "exp": now + timedelta(minutes=settings.access_token_minutes),
    }
    return jwt.encode(payload, settings.jwt_secret, algorithm=settings.jwt_algorithm)


def decode_access_token(token: str) -> dict:
    """Return the claims, or raise ValueError. Callers map ValueError to HTTP 401."""
    settings = get_settings()
    try:
        payload = jwt.decode(
            token,
            settings.jwt_secret,
            algorithms=[settings.jwt_algorithm],
            options={"require": ["exp", "iat", "sub"]},
        )
    except jwt.PyJWTError as exc:
        raise ValueError("invalid or expired token") from exc

    if payload.get("typ") != "access":
        raise ValueError("wrong token type")
    return payload


# --- Signed media URLs -------------------------------------------------------
# The HLS player fetches segments directly, so the token has to travel in the URL.
# It is bound to one video id and expires after SIGNED_URL_TTL_SECONDS.

def sign_stream_token(video_id: str, ttl_seconds: int | None = None) -> str:
    settings = get_settings()
    expires = int(time.time()) + (ttl_seconds or settings.signed_url_ttl_seconds)
    message = f"{video_id}:{expires}".encode()
    digest = hmac.new(settings.signed_url_secret.encode(), message, hashlib.sha256).hexdigest()
    return f"{expires}.{digest}"


def verify_stream_token(token: str, video_id: str) -> bool:
    try:
        expires_str, digest = token.split(".", 1)
        expires = int(expires_str)
    except ValueError:
        return False

    if expires < time.time():
        return False

    settings = get_settings()
    message = f"{video_id}:{expires}".encode()
    expected = hmac.new(settings.signed_url_secret.encode(), message, hashlib.sha256).hexdigest()
    return hmac.compare_digest(expected, digest)
