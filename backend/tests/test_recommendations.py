def test_recommendations_use_the_callers_watch_and_tag_signals(client, make_user, make_video):
    from sqlalchemy import select
    from app.db.session import SessionLocal
    from app.models.tag import Tag, video_tags
    from app.models.user import User as UserModel
    from app.models.video import Video

    user = make_user("recommendations@example.com")
    watched = make_video("recommendations@example.com", title="Mountain walk")
    related = make_video("recommendations@example.com", title="Alpine trails")
    unrelated = make_video("recommendations@example.com", title="Pasta basics")
    client.patch(f"/videos/{watched}", json={"tags": ["hiking", "outdoors"]}, headers=user["headers"])
    client.patch(f"/videos/{related}", json={"tags": ["hiking"]}, headers=user["headers"])
    client.patch(f"/videos/{unrelated}", json={"tags": ["cooking"]}, headers=user["headers"])
    client.put(f"/videos/{watched}/progress", json={"position_seconds": 25, "duration_seconds": 60}, headers=user["headers"])

    response = client.get("/recommendations", headers=user["headers"])
    assert response.status_code == 200, response.text
    payload = response.json()
    ids = [item["video_id"] for item in payload["items"]]
    assert watched not in ids
    assert ids[0] == related
    assert unrelated in ids
    assert payload["cold_start"] is False

    other = make_user("recommendations-other@example.com")
    assert client.get("/recommendations", headers=other["headers"]).json()["cold_start"] is True


def test_recommendations_fall_back_to_recent_for_new_users(client, make_user, make_video):
    user = make_user("recommendations-cold@example.com")
    older = make_video("recommendations-cold@example.com", title="Older")
    newer = make_video("recommendations-cold@example.com", title="Newer")
    response = client.get("/recommendations", headers=user["headers"])
    assert response.status_code == 200
    payload = response.json()
    assert payload["cold_start"] is True
    assert [item["video_id"] for item in payload["items"]] == [newer, older]
