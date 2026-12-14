def test_tag_suggestions_use_only_related_library_metadata(client, make_user, make_video):
    owner = make_user("tag-suggestions@example.com")
    target = make_video("tag-suggestions@example.com", title="Alpine walk")
    same_folder = make_video("tag-suggestions@example.com", title="Family event")
    related_title = make_video("tag-suggestions@example.com", title="Alpine vista")
    client.patch(f"/videos/{target}", json={"folder_path": "/Trips"}, headers=owner["headers"])
    client.patch(f"/videos/{same_folder}", json={"folder_path": "/Trips", "tags": ["mountains"]}, headers=owner["headers"])
    client.patch(f"/videos/{related_title}", json={"folder_path": "/Scenery", "tags": ["hiking"]}, headers=owner["headers"])

    response = client.get(f"/videos/{target}/tag-suggestions", headers=owner["headers"])
    assert response.status_code == 200, response.text
    items = response.json()["items"]
    assert items[0]["name"] == "mountains"
    assert items[0]["reason"] == "Used in this folder"
    assert "hiking" in [item["name"] for item in items]

    other = make_user("tag-suggestions-other@example.com")
    assert client.get(f"/videos/{target}/tag-suggestions", headers=other["headers"]).status_code == 404
