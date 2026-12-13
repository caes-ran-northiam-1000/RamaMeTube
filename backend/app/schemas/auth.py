from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    public_id: str
    email: EmailStr
    display_name: str
    is_admin: bool
    quota_bytes: int
    used_bytes: int
    two_factor_enabled: bool = Field(validation_alias="totp_enabled")
    preferences: dict
    created_at: datetime
    last_login_at: datetime | None = None


class TokenPairOut(BaseModel):
    access_token: str
    refresh_token: str
    expires_in: int
    token_type: Literal["Bearer"] = "Bearer"


class TwoFactorChallengeOut(BaseModel):
    two_factor_required: Literal[True] = True
    challenge_token: str
    expires_in: int


class DeviceOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    name: str
    user_agent: str
    ip: str | None = None
    created_at: datetime
    last_seen_at: datetime
    expires_at: datetime


class TwoFactorSetupOut(BaseModel):
    secret: str
    otpauth_uri: str


class RecoveryCodesOut(BaseModel):
    recovery_codes: list[str] = Field(description="Shown once. Store them somewhere safe.")


class ProfileUpdate(BaseModel):
    display_name: str | None = Field(default=None, max_length=120)
    preferences: dict | None = None
