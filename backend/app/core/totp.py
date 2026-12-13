import base64
import hashlib
import secrets

import pyotp
from cryptography.fernet import Fernet, InvalidToken

from app.config import get_settings
from app.core.security import hash_token

RECOVERY_CODE_COUNT = 8


def _fernet() -> Fernet:
    # Encryption key derived from JWT_SECRET, so no new environment variable is needed.
    # Rotating JWT_SECRET makes existing TOTP secrets unreadable. If that is a concern,
    # add a dedicated TOTP_ENCRYPTION_KEY and re-encrypt the stored secrets when rotating.
    digest = hashlib.sha256(b"ramametube-totp-v1:" + get_settings().jwt_secret.encode()).digest()
    return Fernet(base64.urlsafe_b64encode(digest))


def new_secret() -> str:
    return pyotp.random_base32()


def encrypt_secret(secret: str) -> bytes:
    """Encrypt a TOTP seed for storage in the users.totp_secret_enc BYTEA column."""
    return _fernet().encrypt(secret.encode())


def decrypt_secret(encrypted: str | bytes) -> str:
    try:
        token = encrypted.encode() if isinstance(encrypted, str) else encrypted
        return _fernet().decrypt(token).decode()
    except InvalidToken as exc:
        raise ValueError("TOTP secret cannot be decrypted") from exc


def provisioning_uri(secret: str, account_email: str) -> str:
    return pyotp.TOTP(secret).provisioning_uri(
        name=account_email,
        issuer_name=get_settings().totp_issuer,
    )


def verify_code(secret: str, code: str) -> bool:
    # valid_window=1 accepts the previous and next 30-second step, for clock drift.
    return pyotp.TOTP(secret).verify(code.strip(), valid_window=1)


def generate_recovery_codes() -> tuple[list[str], list[str]]:
    """Return (plain codes to show once, hashes to store)."""
    plain = []
    for _ in range(RECOVERY_CODE_COUNT):
        raw = secrets.token_hex(5)                       # 10 hex characters
        plain.append(f"{raw[:5]}-{raw[5:]}")
    return plain, [hash_token(code.replace("-", "").lower()) for code in plain]


def consume_recovery_code(code: str, stored_hashes: list[str]) -> int | None:
    """Return the index of the matching unused code, or None. The caller must delete that hash."""
    candidate = hash_token(code.replace("-", "").strip().lower())
    for index, stored in enumerate(stored_hashes):
        if secrets.compare_digest(candidate, stored):
            return index
    return None
