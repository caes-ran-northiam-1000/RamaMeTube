import pyotp
from sqlalchemy import select

from app.db.session import SessionLocal
from app.models.audit_log import AuditLog

PASSWORD = "a-long-test-password"  # noqa: S105


def test_security_events_are_recorded_for_auth_and_sharing(client, make_user, make_video):
    user = make_user("audit@example.com")
    video_id = make_video("audit@example.com", title="Audit clip")

    # Failed and successful authentication are both recorded.
    failed = client.post(
        "/auth/login", json={"email": user["email"], "password": "incorrect-password"}
    )
    assert failed.status_code == 401

    # Two-factor enable and disable are audited.
    setup = client.post("/auth/2fa/setup", headers=user["headers"])
    assert setup.status_code == 200
    secret = setup.json()["secret"]
    enabled = client.post(
        "/auth/2fa/enable",
        json={"code": pyotp.TOTP(secret).now()},
        headers=user["headers"],
    )
    assert enabled.status_code == 200
    disabled = client.post(
        "/auth/2fa/disable",
        json={"code": pyotp.TOTP(secret).now()},
        headers=user["headers"],
    )
    assert disabled.status_code == 204

    created = client.post(
        f"/videos/{video_id}/shares",
        json={"expires_in_days": 7, "password": "share-password"},
        headers=user["headers"],
    )
    assert created.status_code == 201
    share_id = created.json()["id"]
    revoked = client.delete(f"/shares/{share_id}", headers=user["headers"])
    assert revoked.status_code == 204

    # Account deletion is queued (the test fixture stubs Celery) and audited.
    deleted = client.request(
        "DELETE", "/account", json={"password": PASSWORD}, headers=user["headers"]
    )
    assert deleted.status_code == 202

    with SessionLocal() as db:
        actions = set(db.scalars(select(AuditLog.action)).all())

    assert {
        "login",
        "login_failed",
        "two_factor_enabled",
        "two_factor_disabled",
        "share_created",
        "share_revoked",
        "account_delete_queued",
    } <= actions


def test_share_responses_are_never_indexed_or_cached(client):
    response = client.get("/s/this-token-does-not-exist")

    assert response.status_code == 404
    assert response.headers["x-robots-tag"] == "noindex, nofollow"
    assert response.headers["cache-control"] == "private, no-store"
