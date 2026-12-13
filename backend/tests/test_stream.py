from sqlalchemy import select

from app.core.security import sign_stream_token, verify_stream_token
from app.db.session import SessionLocal
from app.models.video import Video, VideoRendition

PASSWORD = "a-long-test-password"


def _add_renditions(email: str, public_id: str) -> None:
    with SessionLocal() as db:
        video = db.scalar(select(Video).where(Video.public_id == public_id))
        db.add_all([
            VideoRendition(video_id=video.id, name="360p", width=640, height=360, bitrate_kbps=800, size_bytes=1),
            VideoRendition(video_id=video.id, name="720p", width=1280, height=720, bitrate_kbps=2500, size_bytes=1),
        ])
        db.commit()


def test_token_is_bound_to_one_video():
    token = sign_stream_token("v_aaaaaa")
    assert verify_stream_token(token, "v_aaaaaa") is True
    assert verify_stream_token(token, "v_bbbbbb") is False


def test_tampered_token_is_rejected():
    token = sign_stream_token("v_aaaaaa")
    expires, digest = token.split(".", 1)
    forged = f"{int(expires) + 3600}.{digest}"
    assert verify_stream_token(forged, "v_aaaaaa") is False


def test_expired_token_is_rejected():
    token = sign_stream_token("v_aaaaaa", ttl_seconds=-1)
    assert verify_stream_token(token, "v_aaaaaa") is False


def test_garbage_token_is_rejected():
    assert verify_stream_token("not-a-token", "v_aaaaaa") is False


def test_master_playlist_lists_every_rendition(client, make_user, make_video):
    make_user("play@example.com")
    video_pub = make_video("play@example.com", title="Playable")
    _add_renditions("play@example.com", video_pub)

    token = sign_stream_token(video_pub)
    r = client.get(f"/videos/{video_pub}/hls/master.m3u8", params={"token": token})

    assert r.status_code == 200
    assert r.headers["content-type"].startswith("application/vnd.apple.mpegurl")
    assert "RESOLUTION=640x360" in r.text
    assert "RESOLUTION=1280x720" in r.text
    assert f"360p/index.m3u8?token={token}" in r.text


def test_playlist_without_a_valid_token_is_refused(client, make_user, make_video):
    make_user("bad@example.com")
    video_pub = make_video("bad@example.com")

    assert client.get(f"/videos/{video_pub}/hls/master.m3u8").status_code == 422  # token missing
    forged = sign_stream_token("v_otherone")
    assert client.get(f"/videos/{video_pub}/hls/master.m3u8", params={"token": forged}).status_code == 401


def test_playback_info_needs_a_ready_video(client, make_user, make_video):
    user = make_user("notready@example.com")
    pending = make_video("notready@example.com", status="processing")

    r = client.get(f"/videos/{pending}/stream", headers=user["headers"])
    assert r.status_code == 400
    assert "processing" in r.json()["error"]["message"]


def test_playback_info_for_ready_video(client, make_user, make_video):
    user = make_user("ready-play@example.com")
    video_pub = make_video("ready-play@example.com", title="Go")
    _add_renditions("ready-play@example.com", video_pub)

    r = client.get(f"/videos/{video_pub}/stream", headers=user["headers"])
    assert r.status_code == 200
    body = r.json()
    assert body["master_url"].startswith(f"/videos/{video_pub}/hls/master.m3u8?token=")
    assert body["renditions"] == ["360p", "720p"]
