def test_bulk_video_updates_are_atomic_and_user_scoped(client, make_user, make_video):
    owner = make_user("bulk-owner@example.com")
    other = make_user("bulk-other@example.com")
    first = make_video("bulk-owner@example.com", title="First")
    second = make_video("bulk-owner@example.com", title="Second")
    foreign = make_video("bulk-other@example.com", title="Private")

    response = client.patch(
        "/videos/bulk",
        json={"video_ids": [first, second], "is_favorite": True, "folder_path": "/Archive", "tags": ["batch"]},
        headers=owner["headers"],
    )
    assert response.status_code == 200, response.text
    assert response.json()["updated"] == 2
    assert client.get(f"/videos/{first}", headers=owner["headers"]).json()["folder_path"] == "/Archive"
    assert client.get(f"/videos/{second}", headers=owner["headers"]).json()["is_favorite"] is True

    denied = client.patch(
        "/videos/bulk",
        json={"video_ids": [first, foreign], "is_favorite": False},
        headers=owner["headers"],
    )
    assert denied.status_code == 404
    assert client.get(f"/videos/{first}", headers=owner["headers"]).json()["is_favorite"] is True
    assert client.get(f"/videos/{foreign}", headers=other["headers"]).json()["is_favorite"] is False


def test_bulk_video_update_validates_folder_and_empty_operations(client, make_user, make_video):
    user = make_user("bulk-validation@example.com")
    video = make_video("bulk-validation@example.com")
    bad_folder = client.patch(
        "/videos/bulk",
        json={"video_ids": [video], "folder_path": "/../outside"},
        headers=user["headers"],
    )
    assert bad_folder.status_code == 400
    empty = client.patch(
        "/videos/bulk",
        json={"video_ids": [video]},
        headers=user["headers"],
    )
    assert empty.status_code == 400
