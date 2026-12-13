from urllib.parse import urlparse, parse_qs

import pytest

from app.storage.base import get_storage


def _signed_path(storage, key: str, ttl: int = 60) -> tuple[str, dict[str, str]]:
    parsed = urlparse(storage.presigned_url(key, ttl))
    query = parse_qs(parsed.query)
    return parsed.path, {name: values[0] for name, values in query.items()}


def test_local_file_requires_valid_signature_and_serves_content(client):
    storage = get_storage()
    key = "tests/private-sample.txt"
    storage.put_bytes(key, b"signed local media")
    path, params = _signed_path(storage, key)

    response = client.get(path, params=params)

    assert response.status_code == 200
    assert response.content == b"signed local media"
    assert response.headers["content-type"].startswith("text/plain")
    assert response.headers["cache-control"] == "private, no-store"


def test_local_file_rejects_a_forged_signature(client):
    storage = get_storage()
    key = "tests/forged.txt"
    storage.put_bytes(key, b"not public")
    path, params = _signed_path(storage, key)
    params["sig"] = "0" * 64

    assert client.get(path, params=params).status_code == 403


def test_local_file_rejects_an_expired_signature(client):
    storage = get_storage()
    key = "tests/expired.txt"
    storage.put_bytes(key, b"expired")
    path, params = _signed_path(storage, key, ttl=-5)

    assert client.get(path, params=params).status_code == 403


def test_local_storage_rejects_path_traversal():
    storage = get_storage()
    # The local adapter's path check is the final security boundary, including
    # callers outside the HTTP route.
    if hasattr(storage, "local_path"):
        with pytest.raises(ValueError):
            storage.local_path("../outside.txt")
