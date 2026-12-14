from sqlalchemy import select

from app.db.session import SessionLocal
from app.models.user import User
from app.models.video import Video, VideoRendition


def test_storage_usage_exposes_capacity_and_category_breakdown(client, make_user, make_video):
    user = make_user("storage-breakdown@example.com")
    video_id = make_video("storage-breakdown@example.com", title="Storage sample")

    with SessionLocal() as db:
        owner = db.scalar(select(User).where(User.email == user["email"]))
        video = db.scalar(select(Video).where(Video.public_id == video_id))
        owner.used_bytes = 5000
        owner.quota_bytes = 10000
        db.add(VideoRendition(
            video_id=video.id,
            name="360p",
            width=640,
            height=360,
            bitrate_kbps=500,
            size_bytes=2000,
        ))
        db.commit()

    response = client.get("/storage/usage", headers=user["headers"])
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["originals_bytes"] == 1000
    assert body["transcodes_bytes"] == 2000
    assert body["other_bytes"] == 2000
    assert body["available_bytes"] == 5000
    assert body["max_upload_bytes"] > 0
