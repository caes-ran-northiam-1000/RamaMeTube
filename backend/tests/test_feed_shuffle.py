def _ids(client, headers, **params):
    return client.get("/feed", params=params, headers=headers).json()


def test_shuffle_pages_cover_every_video_exactly_once(client, make_user, make_video):
    user = make_user("feed@example.com")
    all_ids = {make_video("feed@example.com", title=f"v{i}") for i in range(25)}

    first = _ids(client, user["headers"], mode="shuffle", page=1)
    seed = first["seed"]
    assert seed is not None

    seen: list[str] = [item["video_id"] for item in first["items"]]
    page = 2
    while True:
        body = _ids(client, user["headers"], mode="shuffle", page=page, seed=seed)
        seen += [item["video_id"] for item in body["items"]]
        if not body["has_more"]:
            break
        page += 1

    assert len(seen) == len(set(seen)) == 25      # no repeats
    assert set(seen) == all_ids                    # no skips


def test_same_seed_gives_the_same_order(client, make_user, make_video):
    user = make_user("stable@example.com")
    for i in range(10):
        make_video("stable@example.com", title=f"s{i}")

    a = _ids(client, user["headers"], mode="shuffle", page=1, seed=4242)
    b = _ids(client, user["headers"], mode="shuffle", page=1, seed=4242)
    assert [i["video_id"] for i in a["items"]] == [i["video_id"] for i in b["items"]]


def test_different_seed_changes_the_order(client, make_user, make_video):
    user = make_user("reshuffle@example.com")
    for i in range(10):
        make_video("reshuffle@example.com", title=f"r{i}")

    a = _ids(client, user["headers"], mode="shuffle", page=1, seed=1)
    b = _ids(client, user["headers"], mode="shuffle", page=1, seed=2)
    assert [i["video_id"] for i in a["items"]] != [i["video_id"] for i in b["items"]]


def test_only_ready_videos_appear_in_the_feed(client, make_user, make_video):
    user = make_user("ready@example.com")
    ready = make_video("ready@example.com", title="ready")
    make_video("ready@example.com", title="pending", status="processing")

    body = _ids(client, user["headers"], mode="shuffle", page=1)
    assert [item["video_id"] for item in body["items"]] == [ready]


def test_trashed_videos_are_excluded(client, make_user, make_video):
    user = make_user("trash-feed@example.com")
    keep = make_video("trash-feed@example.com", title="keep")
    gone = make_video("trash-feed@example.com", title="gone")
    client.delete(f"/videos/{gone}", headers=user["headers"])

    body = _ids(client, user["headers"], mode="shuffle", page=1)
    assert [item["video_id"] for item in body["items"]] == [keep]


def test_recent_mode_is_newest_first_and_has_no_seed(client, make_user, make_video):
    user = make_user("recent@example.com")
    older = make_video("recent@example.com", title="older")
    newer = make_video("recent@example.com", title="newer")

    body = _ids(client, user["headers"], mode="recent", page=1)
    assert body["seed"] is None
    assert [item["video_id"] for item in body["items"]] == [newer, older]
