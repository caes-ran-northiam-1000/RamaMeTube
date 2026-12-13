import hashlib
import hmac
import shutil
import time
from pathlib import Path

from app.config import Settings
from app.storage.base import ObjectStorage


class LocalStorage(ObjectStorage):
    def __init__(self, settings: Settings) -> None:
        self._root = Path(settings.local_storage_root).resolve()
        self._root.mkdir(parents=True, exist_ok=True)
        self._base_url = settings.public_base_url.rstrip("/")
        self._secret = settings.signed_url_secret.encode()

    def _path(self, key: str) -> Path:
        target = (self._root / key).resolve()
        if self._root not in target.parents and target != self._root:
            raise ValueError("key escapes the storage root")
        return target

    def put_file(self, key: str, path, content_type: str | None = None) -> None:
        target = self._path(key)
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(path, target)

    def put_bytes(self, key: str, data: bytes, content_type: str | None = None) -> None:
        target = self._path(key)
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(data)

    def get_file(self, key: str, dest) -> None:
        source = self._path(key)
        if not source.is_file():
            raise FileNotFoundError(key)
        shutil.copy2(source, dest)

    def read_bytes(self, key: str) -> bytes:
        source = self._path(key)
        if not source.is_file():
            raise FileNotFoundError(key)
        return source.read_bytes()

    def delete_object(self, key: str) -> None:
        self._path(key).unlink(missing_ok=True)

    def delete_prefix(self, prefix: str) -> int:
        target = self._path(prefix)
        if not target.is_dir():
            return 0
        count = sum(1 for p in target.rglob("*") if p.is_file())
        shutil.rmtree(target)
        return count

    def presigned_url(self, key: str, ttl_seconds: int) -> str:
        expires = int(time.time()) + ttl_seconds
        sig = hmac.new(self._secret, f"{key}:{expires}".encode(), hashlib.sha256).hexdigest()
        return f"{self._base_url}/files/{key}?expires={expires}&sig={sig}"

    def local_path(self, key: str) -> Path:
        """Return a traversal-checked local path for the signed file endpoint."""
        return self._path(key)

    def verify(self, key: str, expires: int, sig: str) -> bool:
        """Used by the /files route, which is not written yet."""
        if expires < time.time():
            return False
        expected = hmac.new(self._secret, f"{key}:{expires}".encode(), hashlib.sha256).hexdigest()
        return hmac.compare_digest(expected, sig)
