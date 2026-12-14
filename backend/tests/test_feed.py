def test_feed_returns_owned_videos_with_stable_seeded_shuffle(client, make_user, make_video):
    user = make_user("feed@example.com")
    video_ids = [
        make_video("feed@example.com", title=f"Video {index}")
        for index in range(3)
    ]

    recent = client.get("/feed?mode=recent", headers=user["headers"])
    assert recent.status_code == 200, recent.text
    recent_items = recent.json()["items"]
    assert {item["video_id"] for item in recent_items} == set(video_ids)
    assert all(item["title"].startswith("Video ") for item in recent_items)

    first = client.get("/feed?mode=shuffle&seed=123", headers=user["headers"])
    second = client.get("/feed?mode=shuffle&seed=123", headers=user["headers"])
    assert first.status_code == 200, first.text
    assert [item["video_id"] for item in first.json()["items"]] == [
        item["video_id"] for item in second.json()["items"]
    ]
