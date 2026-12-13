import secrets

from sqlalchemy import MetaData
from sqlalchemy.orm import DeclarativeBase

# Stable constraint names, so Alembic autogenerate produces the same names every time.
NAMING_CONVENTION = {
    "ix": "%(column_0_label)s_idx",
    "uq": "%(table_name)s_%(column_0_name)s_key",
    "ck": "%(table_name)s_%(constraint_name)s",
    "fk": "%(table_name)s_%(column_0_name)s_fkey",
    "pk": "%(table_name)s_pkey",
}


class Base(DeclarativeBase):
    metadata = MetaData(naming_convention=NAMING_CONVENTION)


_ALPHABET = "abcdefghijklmnopqrstuvwxyz0123456789"


def new_public_id(prefix: str, length: int = 6) -> str:
    """Random, non-sequential id such as 'v_8fk2q1'. Used in URLs and storage paths."""
    return f"{prefix}_" + "".join(secrets.choice(_ALPHABET) for _ in range(length))
