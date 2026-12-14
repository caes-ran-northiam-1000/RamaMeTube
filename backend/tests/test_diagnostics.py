from app.services import diagnostics_service


def test_system_diagnostics_requires_authentication(client):
    response = client.get("/system/diagnostics")
    assert response.status_code == 401


def test_system_diagnostics_returns_safe_status_only_report(client, make_user, monkeypatch):
    user = make_user("diagnostics@example.com")
    monkeypatch.setattr(diagnostics_service, "snapshot", lambda: {
        "overall": "degraded",
        "checked_at": "2026-12-14T12:00:00+00:00",
        "storage_backend": "local",
        "checks": {
            "api": {"status": "ok", "detail": "The API responded to this request."},
            "database": {"status": "ok", "detail": "Database connection is responding."},
            "broker": {"status": "unavailable", "detail": "Task broker connectivity could not be verified."},
            "worker": {"status": "unavailable", "detail": "No background worker response was received."},
            "storage": {"status": "ok", "detail": "Local media folder is writable."},
        },
    })
    response = client.get("/system/diagnostics", headers=user["headers"])
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["overall"] == "degraded"
    assert set(body["checks"]) == {"api", "database", "broker", "worker", "storage"}
    serialized = response.text.lower()
    assert "password" not in serialized
    assert "secret" not in serialized
    assert "localhost" not in serialized
