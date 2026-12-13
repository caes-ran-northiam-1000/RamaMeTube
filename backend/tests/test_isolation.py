from sqlalchemy import select

from app.db.session import SessionLocal
from app.models.user import User
from app.models.video import Video

PASSWORD = "a-long-test-password"


def _as_other(make_user):
    return make_user("mallory@example.com")


def test_other_users_video_is_invisible(client, make_user, make_video):
    make_user("alice@example.com")
    alice_video = make_video("alice@example.com", title="Private")
    mallory = _as_other(make_user)
    h = mallory["headers"]

    assert client.get(f"/videos/{alice_video}", headers=h).status_code == 404
    assert client.patch(f"/videos/{alice_video}", json={"title": "x"}, headers=h).status_code == 404
    assert client.delete(f"/videos/{alice_video}", headers=h).status_code == 404
    assert client.get(f"/videos/{alice_video}/stream", headers=h).status_code == 404


def test_other_users_canvas_is_invisible(client, make_user, make_video):
    make_user("alice2@example.com")
    alice_video = make_video("alice2@example.com")
    alice = client.post("/auth/login", json={"email": "alice2@example.com", "password": PASSWORD}).json()
    created = client.post(
        f"/videos/{alice_video}/canvas",
        json={"kind": "note", "title": "Secret", "body": "keep out"},
        headers={"Authorization": f"Bearer {alice['access_token']}"},
    ).json()

    mallory = _as_other(make_user)
    h = mallory["headers"]
    assert client.get(f"/canvas/{created['id']}", headers=h).status_code == 404
    assert client.put(f"/canvas/{created['id']}", json={"title": "x"}, headers=h).status_code == 404
    assert client.delete(f"/canvas/{created['id']}", headers=h).status_code == 404
    assert client.get(f"/videos/{alice_video}/canvas", headers=h).status_code == 404


def test_other_users_share_link_cannot_be_revoked(client, make_user, make_video):
    make_user("alice3@example.com")
    alice_video = make_video("alice3@example.com")
    token = client.post("/auth/login", json={"email": "alice3@example.com", "password": PASSWORD}).json()
    share = client.post(
        f"/videos/{alice_video}/shares",
        json={"expires_in_days": 7},
        headers={"Authorization": f"Bearer {token['access_token']}"},
    ).json()

    mallory = _as_other(make_user)
    assert client.delete(f"/shares/{share['id']}", headers=mallory["headers"]).status_code == 404


def test_other_users_trash_cannot_be_restored_or_purged(client, make_user, make_video):
    make_user("alice4@example.com")
    alice_video = make_video("alice4@example.com")
    alice = client.post("/auth/login", json={"email": "alice4@example.com", "password": PASSWORD}).json()
    alice_h = {"Authorization": f"Bearer {alice['access_token']}"}
    client.delete(f"/videos/{alice_video}", headers=alice_h)

    mallory = _as_other(make_user)
    h = mallory["headers"]
    assert client.post(f"/trash/{alice_video}/restore", headers=h).status_code == 404
    assert client.delete(f"/trash/{alice_video}", headers=h).status_code == 404


def test_search_never_returns_another_users_content(client, make_user, make_video):
    make_user("alice5@example.com")
    make_video("alice5@example.com", title="Zanzibar holiday")
    mallory = _as_other(make_user)

    body = client.get("/search", params={"q": "Zanzibar"}, headers=mallory["headers"]).json()
    assert body["results"] == []


def test_feed_never_includes_another_users_videos(client, make_user, make_video):
    make_user("alice6@example.com")
    make_video("alice6@example.com", title="Theirs")
    mallory = _as_other(make_user)

    body = client.get("/feed", params={"mode": "shuffle", "page": 1}, headers=mallory["headers"]).json()
    assert body["items"] == []


def test_user_rows_are_scoped_in_the_database(make_user, make_video):
    """Not an HTTP test: confirm get_owned itself refuses to cross users."""
    from app.core.errors import NotFound
    from app.core.permissions import get_owned

    make_user("db-a@example.com")
    make_user("db-b@example.com")
    video_pub = make_video("db-a@example.com")

    with SessionLocal() as db:
        intruder = db.scalar(select(User).where(User.email == "db-b@example.com"))
        try:
            get_owned(db, Video, intruder, video_pub)
        except NotFound:
            return
        raise AssertionError("get_owned returned another user's video")
