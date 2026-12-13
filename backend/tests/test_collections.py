def test_manual_playlist_metadata_membership_and_order(client, make_user, make_video):
    user = make_user("playlist-owner@example.com")
    first = make_video(user["email"], title="First")
    second = make_video(user["email"], title="Second")
    third = make_video(user["email"], title="Third")

    created = client.post(
        "/collections",
        headers=user["headers"],
        json={
            "name": "Road trip",
            "description": "Clips for the drive",
            "kind": "manual",
            "sort_mode": "manual",
        },
    )
    assert created.status_code == 201, created.text
    collection = created.json()
    assert collection["description"] == "Clips for the drive"
    assert collection["sort_mode"] == "manual"

    response = client.put(
        f"/collections/{collection['id']}/videos",
        headers=user["headers"],
        json={"video_ids": [first, second], "add": [], "remove": []},
    )
    assert response.status_code == 200
    detail = client.get(f"/collections/{collection['id']}", headers=user["headers"]).json()
    assert [video["public_id"] for video in detail["videos"]] == [first, second]

    client.put(
        f"/collections/{collection['id']}/videos",
        headers=user["headers"],
        json={"video_ids": [], "add": [third], "remove": []},
    )
    detail = client.get(f"/collections/{collection['id']}", headers=user["headers"]).json()
    assert [video["public_id"] for video in detail["videos"]] == [first, second, third]

    client.put(
        f"/collections/{collection['id']}/videos",
        headers=user["headers"],
        json={"video_ids": [third, first, second], "add": [], "remove": []},
    )
    detail = client.get(f"/collections/{collection['id']}", headers=user["headers"]).json()
    assert [video["public_id"] for video in detail["videos"]] == [third, first, second]


def test_newest_playlist_adds_at_the_top_and_is_account_scoped(client, make_user, make_video):
    owner = make_user("playlist-newest@example.com")
    other = make_user("playlist-other@example.com")
    first = make_video(owner["email"], title="Old")
    second = make_video(owner["email"], title="New")
    created = client.post(
        "/collections",
        headers=owner["headers"],
        json={"name": "Newest first", "kind": "manual", "sort_mode": "newest"},
    ).json()

    client.put(
        f"/collections/{created['id']}/videos",
        headers=owner["headers"],
        json={"video_ids": [first], "add": [], "remove": []},
    )
    client.put(
        f"/collections/{created['id']}/videos",
        headers=owner["headers"],
        json={"video_ids": [], "add": [second], "remove": []},
    )

    detail = client.get(f"/collections/{created['id']}", headers=owner["headers"])
    assert detail.status_code == 200
    assert [video["public_id"] for video in detail.json()["videos"]] == [second, first]
    assert client.get(f"/collections/{created['id']}", headers=other["headers"]).status_code == 404
