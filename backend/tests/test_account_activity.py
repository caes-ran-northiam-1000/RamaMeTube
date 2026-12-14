def test_account_activity_is_scoped_and_never_exposes_private_metadata(client, make_user):
    owner = make_user("activity-owner@example.com")
    other = make_user("activity-other@example.com")

    changed = client.post(
        "/auth/password",
        json={"current_password": "a-long-test-password", "new_password": "a-new-long-test-password"},
        headers=owner["headers"],
    )
    assert changed.status_code == 204, changed.text

    response = client.get("/account/activity?limit=20", headers=owner["headers"])
    assert response.status_code == 200, response.text
    body = response.json()
    actions = [item["action"] for item in body["items"]]
    assert "login" in actions
    assert "password_changed" in actions
    assert all(set(item) == {"id", "action", "created_at"} for item in body["items"])
    assert all("ip" not in item and "meta" not in item for item in body["items"])

    other_response = client.get("/account/activity", headers=other["headers"])
    assert other_response.status_code == 200
    assert all(item["action"] == "login" for item in other_response.json()["items"])


def test_account_activity_requires_authentication(client):
    response = client.get("/account/activity")
    assert response.status_code == 401
