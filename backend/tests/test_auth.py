import pyotp

from app.config import get_settings
from app.services import auth_service

PASSWORD = "a-long-test-password"


def test_register_then_login(client):
    r = client.post("/auth/register", json={"email": "rama@example.com", "password": PASSWORD})
    assert r.status_code == 201
    assert r.json()["email"] == "rama@example.com"
    assert "password_hash" not in r.json()

    r = client.post("/auth/login", json={"email": "rama@example.com", "password": PASSWORD})
    assert r.status_code == 200
    body = r.json()
    assert body["token_type"] == "Bearer"
    assert body["access_token"] and body["refresh_token"]


def test_dev_login_uses_only_the_configured_development_account(client, make_user, monkeypatch):
    user = make_user("dev-login@example.com")
    settings = get_settings().model_copy(
        update={
            "environment": "development",
            "enable_dev_login": True,
            "dev_login_email": user["email"],
        }
    )
    monkeypatch.setattr(auth_service, "get_settings", lambda: settings)

    response = client.post("/auth/dev-login")

    assert response.status_code == 200
    assert response.json()["access_token"]
    profile = client.get(
        "/auth/me",
        headers={"Authorization": f"Bearer {response.json()['access_token']}"},
    )
    assert profile.status_code == 200
    assert profile.json()["email"] == user["email"]


def test_dev_login_is_unavailable_outside_development(client, make_user, monkeypatch):
    make_user("dev-disabled@example.com")
    settings = get_settings().model_copy(
        update={
            "environment": "production",
            "enable_dev_login": True,
            "dev_login_email": "dev-disabled@example.com",
        }
    )
    monkeypatch.setattr(auth_service, "get_settings", lambda: settings)

    assert client.post("/auth/dev-login").status_code == 404


def test_duplicate_email_is_rejected_case_insensitively(client):
    client.post("/auth/register", json={"email": "rama@example.com", "password": PASSWORD})
    r = client.post("/auth/register", json={"email": "RAMA@example.com", "password": PASSWORD})
    assert r.status_code == 409
    assert r.json()["error"]["code"] == "conflict"


def test_short_password_is_rejected(client):
    r = client.post("/auth/register", json={"email": "short@example.com", "password": "too-short"})
    assert r.status_code == 400


def test_wrong_password_gets_the_same_generic_error_as_unknown_email(client, make_user):
    make_user("known@example.com")

    wrong_pw = client.post("/auth/login", json={"email": "known@example.com", "password": "nope-nope-nope"})
    unknown = client.post("/auth/login", json={"email": "ghost@example.com", "password": "nope-nope-nope"})

    assert wrong_pw.status_code == unknown.status_code == 401
    assert wrong_pw.json()["error"]["message"] == unknown.json()["error"]["message"]


def test_account_locks_after_repeated_failures(client, make_user):
    make_user("lock@example.com")
    for _ in range(5):
        client.post("/auth/login", json={"email": "lock@example.com", "password": "wrong-wrong-wrong"})

    # Correct password is refused while the lock is active.
    r = client.post("/auth/login", json={"email": "lock@example.com", "password": PASSWORD})
    assert r.status_code == 401
    assert "locked" in r.json()["error"]["message"].lower()


def test_me_requires_a_token(client, make_user):
    assert client.get("/auth/me").status_code == 401

    user = make_user("me@example.com")
    r = client.get("/auth/me", headers=user["headers"])
    assert r.status_code == 200
    assert r.json()["email"] == "me@example.com"


def test_refresh_rotates_the_token(client, make_user):
    user = make_user("rotate@example.com")
    r = client.post("/auth/refresh", json={"refresh_token": user["refresh_token"]})
    assert r.status_code == 200
    assert r.json()["refresh_token"] != user["refresh_token"]


def test_reusing_an_old_refresh_token_revokes_the_session(client, make_user):
    user = make_user("reuse@example.com")
    first = user["refresh_token"]

    rotated = client.post("/auth/refresh", json={"refresh_token": first}).json()["refresh_token"]

    # Presenting the old token again looks like theft: the session is ended.
    assert client.post("/auth/refresh", json={"refresh_token": first}).status_code == 401
    # So the newer token, which was valid a moment ago, is now dead too.
    assert client.post("/auth/refresh", json={"refresh_token": rotated}).status_code == 401


def test_sign_out_everywhere_kills_existing_refresh_tokens(client, make_user):
    user = make_user("everywhere@example.com")
    assert client.get("/devices", headers=user["headers"]).status_code == 200

    r = client.post("/devices/sign-out-all", headers=user["headers"])
    assert r.status_code == 204
    assert client.post("/auth/refresh", json={"refresh_token": user["refresh_token"]}).status_code == 401


def test_two_factor_login_requires_a_code(client, make_user):
    user = make_user("otp@example.com")

    setup = client.post("/auth/2fa/setup", headers=user["headers"]).json()
    code = pyotp.TOTP(setup["secret"]).now()
    enabled = client.post("/auth/2fa/enable", json={"code": code}, headers=user["headers"])
    assert enabled.status_code == 200
    assert len(enabled.json()["recovery_codes"]) == 8

    r = client.post("/auth/login", json={"email": "otp@example.com", "password": PASSWORD})
    assert r.status_code == 200
    challenge = r.json()
    assert challenge["two_factor_required"] is True
    assert "access_token" not in challenge

    bad = client.post("/auth/login/2fa", json={"challenge_token": challenge["challenge_token"], "code": "000000"})
    assert bad.status_code == 401

    good = client.post(
        "/auth/login/2fa",
        json={"challenge_token": challenge["challenge_token"], "code": pyotp.TOTP(setup["secret"]).now()},
    )
    assert good.status_code == 200
    assert good.json()["access_token"]


def test_recovery_code_works_once(client, make_user):
    user = make_user("recover@example.com")
    setup = client.post("/auth/2fa/setup", headers=user["headers"]).json()
    enabled = client.post(
        "/auth/2fa/enable",
        json={"code": pyotp.TOTP(setup["secret"]).now()},
        headers=user["headers"],
    ).json()
    recovery = enabled["recovery_codes"][0]

    def challenge():
        return client.post("/auth/login", json={"email": "recover@example.com", "password": PASSWORD}).json()[
            "challenge_token"
        ]

    assert client.post("/auth/login/2fa", json={"challenge_token": challenge(), "code": recovery}).status_code == 200
    assert client.post("/auth/login/2fa", json={"challenge_token": challenge(), "code": recovery}).status_code == 401
