from abc import ABC, abstractmethod
from functools import lru_cache
from pathlib import Path

from app.config import Settings, get_settings


class ObjectStorage(ABC):
    """Storage backend. Keys are relative paths built in storage/paths.py."""

    @abstractmethod
    def put_file(self, key: str, path: Path | str, content_type: str | None = None) -> None: ...

    @abstractmethod
    def put_bytes(self, key: str, data: bytes, content_type: str | None = None) -> None: ...

    @abstractmethod
    def get_file(self, key: str, dest: Path | str) -> None:
        """Download to dest. Raises FileNotFoundError if the key does not exist."""

    @abstractmethod
    def read_bytes(self, key: str) -> bytes:
        """Raises FileNotFoundError if the key does not exist."""

    def read_text(self, key: str) -> str:
        return self.read_bytes(key).decode("utf-8")

    @abstractmethod
    def delete_object(self, key: str) -> None:
        """Missing keys are not an error."""

    @abstractmethod
    def delete_prefix(self, prefix: str) -> int:
        """Delete every key under prefix. Returns the number of objects removed."""

    @abstractmethod
    def presigned_url(self, key: str, ttl_seconds: int) -> str:
        """A short-lived GET URL that the browser can use directly."""


@lru_cache
def get_storage() -> ObjectStorage:
    settings: Settings = get_settings()
    if settings.storage_backend == "s3":
        from app.storage.s3_storage import S3Storage

        return S3Storage(settings)

    from app.storage.local_storage import LocalStorage

    return LocalStorage(settings)
