import hashlib
import os

PASSWORD = "a-long-test-password"
CHUNK = 1024 * 1024


def test_transcode_tasks_use_a_queue_the_worker_consumes():
    from workers.celery_app import celery_app

    assert celery_app.conf.task_default_queue == "default"


def _init(client, headers, filename="holiday.mp4", size=1000, sha=None):
    body = {"filename": filename, "size_bytes": size}
    if sha:
        body["content_sha256"] = sha
    return client.post("/videos/upload/init", json=body, headers=headers)


def _put(client, headers, upload_id, index, data: bytes):
    return client.put(
        f"/videos/upload/{upload_id}",
        content=data,
        headers={**headers, "X-Chunk-Index": str(index), "Content-Type": "application/octet-stream"},
    )


def test_single_chunk_upload_creates_a_processing_video(client, make_user, queued_tasks):
    user = make_user("up@example.com")
    data = os.urandom(1000)

    init = _init(client, user["headers"], size=len(data)).json()
    assert init["total_chunks"] == 1

    assert _put(client, user["headers"], init["upload_id"], 0, data).status_code == 204

    done = client.post(f"/videos/upload/{init['upload_id']}/done", headers=user["headers"])
    assert done.status_code == 202
    assert done.json()["status"] == "processing"

    resumed = client.get(f"/videos/upload/{init['upload_id']}", headers=user["headers"])
    assert resumed.status_code == 200
    assert resumed.json()["status"] == "complete"
    assert resumed.json()["video_id"] == done.json()["video_id"]

    names = [name for name, _args in queued_tasks]
    assert "workers.transcode.process_video" in names


def test_multi_chunk_upload_and_missing_chunk_is_reported(client, make_user):
    user = make_user("chunks@example.com")
    size = 2 * CHUNK + 512 * 1024
    data = os.urandom(size)

    init = _init(client, user["headers"], size=size).json()
    assert init["total_chunks"] == 3

    _put(client, user["headers"], init["upload_id"], 0, data[:CHUNK])
    _put(client, user["headers"], init["upload_id"], 2, data[2 * CHUNK :])

    status = client.get(f"/videos/upload/{init['upload_id']}", headers=user["headers"]).json()
    assert status["missing_chunks"] == [1]

    early = client.post(f"/videos/upload/{init['upload_id']}/done", headers=user["headers"])
    assert early.status_code == 409
    assert early.json()["error"]["details"]["missing_chunks"] == [1]


def test_resending_a_chunk_is_a_no_op(client, make_user):
    user = make_user("resend@example.com")
    data = os.urandom(1000)
    init = _init(client, user["headers"], size=len(data)).json()

    assert _put(client, user["headers"], init["upload_id"], 0, data).status_code == 204
    assert _put(client, user["headers"], init["upload_id"], 0, data).status_code == 204

    status = client.get(f"/videos/upload/{init['upload_id']}", headers=user["headers"]).json()
    assert status["received_chunks"] == [0]


def test_wrong_chunk_size_is_rejected(client, make_user):
    user = make_user("size@example.com")
    init = _init(client, user["headers"], size=1000).json()

    response = _put(client, user["headers"], init["upload_id"], 0, b"short")
    assert response.status_code == 400


def test_checksum_mismatch_is_rejected(client, make_user):
    user = make_user("sum@example.com")
    data = os.urandom(1000)
    init = _init(client, user["headers"], size=len(data)).json()

    response = client.put(
        f"/videos/upload/{init['upload_id']}",
        content=data,
        headers={**user["headers"], "X-Chunk-Index": "0", "X-Chunk-SHA256": "0" * 64},
    )
    assert response.status_code == 400


def test_disallowed_extension_is_refused(client, make_user):
    user = make_user("ext@example.com")
    response = _init(client, user["headers"], filename="malware.exe")
    assert response.status_code == 415


def test_quota_is_enforced_at_init(client, make_user, user_row):
    user = make_user("quota@example.com")
    from app.models.user import User
    from app.db.session import SessionLocal

    with SessionLocal() as db:
        db.query(User).filter(User.email == "quota@example.com").update({"quota_bytes": 500})
        db.commit()

    response = _init(client, user["headers"], size=1000)
    assert response.status_code == 413
    assert response.json()["error"]["code"] == "quota_exceeded"


def test_abort_releases_reserved_quota(client, make_user, user_row):
    user = make_user("abort@example.com")
    before = user_row("abort@example.com").used_bytes

    init = _init(client, user["headers"], size=5000).json()
    assert user_row("abort@example.com").used_bytes == before + 5000

    assert client.delete(f"/videos/upload/{init['upload_id']}", headers=user["headers"]).status_code == 204
    assert user_row("abort@example.com").used_bytes == before


def test_duplicate_content_is_detected_before_upload(client, make_user, make_video):
    user = make_user("dupe@example.com")
    digest = hashlib.sha256(b"same bytes").hexdigest()

    from app.db.session import SessionLocal
    from app.models.user import User
    from app.models.video import Video
    from sqlalchemy import select

    with SessionLocal() as db:
        owner = db.scalar(select(User).where(User.email == "dupe@example.com"))
        db.add(Video(user_id=owner.id, title="Original", original_filename="o.mp4",
                     content_hash=digest, size_bytes=10))
        db.commit()

    response = _init(client, user["headers"], sha=digest)
    assert response.json()["duplicate"] is True
