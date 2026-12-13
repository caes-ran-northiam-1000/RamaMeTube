from fastapi import APIRouter, Depends, Request, status
from pydantic import BaseModel, EmailStr

from app.core.rate_limit import rate_limit
from app.core.request import get_client_ip
from app.dependencies import CurrentDevice, CurrentUser, DbSession
from app.services import auth_service

router = APIRouter(prefix="", tags=["Auth"])
auth_limit = Depends(rate_limit("auth"))


class RegisterIn(BaseModel):
    email: EmailStr
    password: str
    display_name: str | None = None


class LoginIn(BaseModel):
    email: EmailStr
    password: str
    keep_signed_in: bool = True
    device_name: str | None = None


class TwoFactorLoginIn(BaseModel):
    challenge_token: str
    code: str                       # TOTP or recovery code


class RefreshIn(BaseModel):
    refresh_token: str


class PasswordChangeIn(BaseModel):
    current_password: str
    new_password: str


class TotpCodeIn(BaseModel):
    code: str


class ProfileUpdateIn(BaseModel):
    display_name: str | None = None
    preferences: dict | None = None


@router.post("/auth/register", status_code=status.HTTP_201_CREATED, dependencies=[auth_limit])
def register(body: RegisterIn, db: DbSession):
    return auth_service.register(db, body.email, body.password, body.display_name)


@router.post("/auth/login", dependencies=[auth_limit])
def login(body: LoginIn, db: DbSession, request: Request):
    # Returns tokens, or a 2FA challenge when the account has two-factor enabled.
    return auth_service.login(
        db, body.email, body.password, body.keep_signed_in, body.device_name, get_client_ip(request)
    )


@router.post("/auth/dev-login", dependencies=[auth_limit])
def dev_login(db: DbSession, request: Request):
    # This route is disabled unless the development Compose profile explicitly enables it.
    return auth_service.development_login(db, get_client_ip(request))


@router.post("/auth/login/2fa", dependencies=[auth_limit])
def login_2fa(body: TwoFactorLoginIn, db: DbSession, request: Request):
    return auth_service.complete_two_factor_login(
        db, body.challenge_token, body.code, get_client_ip(request)
    )


@router.post("/auth/refresh")
def refresh(body: RefreshIn, db: DbSession):
    # Rotates the refresh token: the old one stops working immediately.
    return auth_service.refresh(db, body.refresh_token)


@router.post("/auth/logout", status_code=status.HTTP_204_NO_CONTENT)
def logout(user: CurrentUser, device: CurrentDevice, db: DbSession):
    auth_service.logout_current_device(db, user, device)


@router.get("/auth/me")
def me(user: CurrentUser):
    return auth_service.serialize_user(user)


@router.patch("/auth/me")
def update_me(body: ProfileUpdateIn, user: CurrentUser, db: DbSession):
    return auth_service.update_profile(db, user, body.model_dump(exclude_unset=True))


@router.post("/auth/password", status_code=status.HTTP_204_NO_CONTENT)
def change_password(
    body: PasswordChangeIn, user: CurrentUser, device: CurrentDevice, db: DbSession
):
    # Signs out every other device but keeps this session active.
    auth_service.change_password(db, user, body.current_password, body.new_password, device.id)


@router.post("/auth/2fa/setup")
def two_factor_setup(user: CurrentUser, db: DbSession):
    # Returns the otpauth URI and a secret for the authenticator app.
    return auth_service.start_two_factor_setup(db, user)


@router.post("/auth/2fa/enable")
def two_factor_enable(
    body: TotpCodeIn, user: CurrentUser, device: CurrentDevice, db: DbSession, request: Request
):
    # Returns recovery codes, shown once.
    return auth_service.enable_two_factor(
        db, user, body.code, device.id, get_client_ip(request)
    )


@router.post("/auth/2fa/disable", status_code=status.HTTP_204_NO_CONTENT)
def two_factor_disable(
    body: TotpCodeIn, user: CurrentUser, device: CurrentDevice, db: DbSession, request: Request
):
    auth_service.disable_two_factor(
        db, user, body.code, device.id, get_client_ip(request)
    )
