from datetime import UTC, datetime, timedelta
from decimal import Decimal

from sqlalchemy import select

from app.db.session import SessionLocal
from app.models.search_history import SearchHistory
from app.models.user import User
from app.models.video import Video
from app.models.watch_state import WatchState


def test_watch_history_pause_remove_and_clear(client, make_user, make_video):
    user = make_user("watch-history@example.com")
    video_id = make_video(user["email"], title="Forest walk")

    saved = client.put(
        f"/videos/{video_id}/progress",
        headers=user["headers"],
        json={"position_seconds": 12, "duration_seconds": 60},
    )
    assert saved.status_code == 204
    history = client.get("/history/watch?q=Forest", headers=user["headers"]).json()["items"]
    assert len(history) == 1
    assert history[0]["watch_percent"] == 20

    paused = client.patch(
        "/history/settings",
        headers=user["headers"],
        json={"watch_paused": True},
    )
    assert paused.status_code == 200
    client.put(
        f"/videos/{video_id}/progress",
        headers=user["headers"],
        json={"position_seconds": 30, "duration_seconds": 60},
    )
    history = client.get("/history/watch", headers=user["headers"]).json()["items"]
    assert history[0]["position_seconds"] == 12

    removed = client.delete(f"/history/watch/{video_id}", headers=user["headers"])
    assert removed.status_code == 204
    assert client.get("/history/watch", headers=user["headers"]).json()["items"] == []


def test_watch_later_is_an_automatic_playlist(client, make_user, make_video):
    user = make_user("watch-later@example.com")
    video_id = make_video(user["email"], title="Save for later")
    updated = client.patch(
        f"/videos/{video_id}",
        headers=user["headers"],
        json={"watch_later": True},
    )
    assert updated.status_code == 200
    response = client.get(
        "/videos?mode=watch_later",
        headers=user["headers"],
    )
    assert [video["public_id"] for video in response.json()["items"]] == [video_id]


def test_search_history_pause_clear_and_account_isolation(client, make_user):
    user = make_user("search-history@example.com")
    other = make_user("search-history-other@example.com")

    assert client.get("/search?q=first", headers=user["headers"]).status_code == 200
    entries = client.get("/history/search", headers=user["headers"]).json()["items"]
    assert [entry["query"] for entry in entries] == ["first"]

    paused = client.patch(
        "/history/settings",
        headers=user["headers"],
        json={"search_paused": True},
    )
    assert paused.status_code == 200
    client.get("/search?q=second", headers=user["headers"])
    assert [entry["query"] for entry in client.get(
        "/history/search", headers=user["headers"]
    ).json()["items"]] == ["first"]

    assert client.get("/history/search", headers=other["headers"]).json()["items"] == []
    cleared = client.delete("/history/search", headers=user["headers"])
    assert cleared.status_code == 204
    assert client.get("/history/search", headers=user["headers"]).json()["items"] == []


def test_retention_setting_removes_expired_watch_and_search_entries(client, make_user, make_video):
    user = make_user("history-retention@example.com")
    video_id = make_video(user["email"], title="Old film")
    with SessionLocal() as db:
        owner = db.scalar(select(User).where(User.email == user["email"]))
        video = db.scalar(select(Video).where(Video.public_id == video_id))
        old = datetime.now(UTC) - timedelta(days=125)
        db.add(
            WatchState(
                user_id=owner.id,
                video_id=video.id,
                position_seconds=Decimal("10"),
                percent=Decimal("10"),
                completed=False,
                play_count=1,
                last_watched_at=old,
            )
        )
        db.add(SearchHistory(user_id=owner.id, query="old query", created_at=old))
        db.commit()

    updated = client.patch(
        "/history/settings",
        headers=user["headers"],
        json={"retention_months": 3},
    )
    assert updated.status_code == 200
    assert updated.json()["retention_months"] == 3
    assert client.get("/history/watch", headers=user["headers"]).json()["items"] == []
    assert client.get("/history/search", headers=user["headers"]).json()["items"] == []
