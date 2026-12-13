PASSWORD = "a-long-test-password"


def _note(client, headers, video_pub, **overrides):
    body = {"kind": "note", "title": "Sunset", "body": "Palolem beach", "timestamp_seconds": 12.5, "tags": ["goa"]}
    body.update(overrides)
    return client.post(f"/videos/{video_pub}/canvas", json=body, headers=headers)


def test_create_and_list_a_note_with_tags(client, make_user, make_video):
    user = make_user("canvas@example.com")
    video_pub = make_video("canvas@example.com")

    created = _note(client, user["headers"], video_pub)
    assert created.status_code == 201
    artefact = created.json()
    assert artefact["type"] == "note"
    assert artefact["tags"] == ["goa"]

    listed = client.get(f"/videos/{video_pub}/canvas", headers=user["headers"]).json()["items"]
    assert [a["id"] for a in listed] == [artefact["id"]]


def test_update_changes_only_the_given_fields(client, make_user, make_video):
    user = make_user("edit@example.com")
    video_pub = make_video("edit@example.com")
    artefact = _note(client, user["headers"], video_pub).json()

    r = client.put(f"/canvas/{artefact['id']}", json={"title": "Renamed"}, headers=user["headers"])
    assert r.status_code == 200
    assert r.json()["title"] == "Renamed"
    assert r.json()["body"] == "Palolem beach"


def test_checklist_items_are_stored_in_data(client, make_user, make_video):
    user = make_user("list@example.com")
    video_pub = make_video("list@example.com")
    r = client.post(
        f"/videos/{video_pub}/canvas",
        json={"kind": "checklist", "title": "Pack", "items": [{"text": "Tent", "done": False}]},
        headers=user["headers"],
    )
    assert r.status_code == 201
    assert r.json()["data"]["items"] == [{"text": "Tent", "done": False}]


def test_order_can_be_saved_and_read_back(client, make_user, make_video):
    user = make_user("order@example.com")
    video_pub = make_video("order@example.com")
    first = _note(client, user["headers"], video_pub, title="first").json()["id"]
    second = _note(client, user["headers"], video_pub, title="second").json()["id"]

    r = client.put(
        f"/videos/{video_pub}/canvas/order",
        json={"artefact_ids": [second, first]},
        headers=user["headers"],
    )
    assert r.status_code == 204

    listed = client.get(f"/videos/{video_pub}/canvas", headers=user["headers"]).json()["items"]
    assert [a["id"] for a in listed] == [second, first]


def test_delete_is_soft_and_hides_the_artefact(client, make_user, make_video):
    user = make_user("gone@example.com")
    video_pub = make_video("gone@example.com")
    artefact = _note(client, user["headers"], video_pub).json()

    assert client.delete(f"/canvas/{artefact['id']}", headers=user["headers"]).status_code == 204
    assert client.get(f"/canvas/{artefact['id']}", headers=user["headers"]).status_code == 404
    assert client.get(f"/videos/{video_pub}/canvas", headers=user["headers"]).json()["items"] == []


def test_timeline_lists_notes_across_videos(client, make_user, make_video):
    user = make_user("timeline@example.com")
    one = make_video("timeline@example.com", title="One")
    two = make_video("timeline@example.com", title="Two")
    _note(client, user["headers"], one, title="a")
    _note(client, user["headers"], two, title="b")

    body = client.get("/canvas/timeline", headers=user["headers"]).json()
    titles = {item["artefact"]["title"] for item in body["items"]}
    assert titles == {"a", "b"}


def test_unknown_kind_is_a_validation_error(client, make_user, make_video):
    user = make_user("kind@example.com")
    video_pub = make_video("kind@example.com")
    r = client.post(f"/videos/{video_pub}/canvas", json={"kind": "banana"}, headers=user["headers"])
    assert r.status_code == 422
    assert r.json()["error"]["code"] == "validation_error"


def test_validation_errors_do_not_echo_the_password(client):
    r = client.post("/auth/login", json={"email": "not-an-email", "password": "hunter2-secret"})
    assert r.status_code == 422
    assert "hunter2-secret" not in r.text
