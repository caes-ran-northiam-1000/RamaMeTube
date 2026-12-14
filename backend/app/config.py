from functools import lru_cache
from typing import Annotated, Literal

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    # --- App -----------------------------------------------------------------
    environment: Literal["development", "production"] = "production"
    log_level: Literal["debug", "info", "warning", "error"] = "info"
    api_root_path: str = "/api"
    public_base_url: str = "http://localhost:7000"
    cors_origins: Annotated[list[str], NoDecode] = Field(default_factory=lambda: ["http://localhost:7000"])

    # --- Data stores ---------------------------------------------------------
    database_url: str
    redis_url: str = "redis://redis:6379/0"
    celery_broker_url: str = "redis://redis:6379/1"
    celery_result_backend: str = "redis://redis:6379/2"

    # --- Storage -------------------------------------------------------------
    storage_backend: Literal["s3", "local"] = "s3"
    local_storage_root: str = "/storage"
    s3_endpoint_url: str | None = None         # internal, e.g. http://minio:9000
    s3_public_url: str = "http://localhost:9000"
    s3_access_key: str = ""
    s3_secret_key: str = ""
    s3_bucket: str = "ramametube"
    s3_region: str = "us-east-1"
    signed_url_secret: str
    signed_url_ttl_seconds: int = 300

    # --- Auth ----------------------------------------------------------------
    jwt_secret: str
    jwt_algorithm: str = "HS256"
    access_token_minutes: int = 15
    refresh_token_days: int = 30
    totp_issuer: str = "RamaMETube"
    allow_registration: bool = True
    enable_dev_login: bool = False
    dev_login_email: str = ""

    # --- Rate limits (per minute) -------------------------------------------
    rate_limit_auth_per_minute: int = 10
    rate_limit_default_per_minute: int = 300

    # --- Uploads and transcoding --------------------------------------------
    upload_chunk_mb: int = 8
    max_upload_gb: int = 10
    default_quota_gb: int = 50
    allowed_video_extensions: Annotated[list[str], NoDecode] = Field(
        default_factory=lambda: ["mp4", "mov", "mkv", "webm", "avi", "m4v"]
    )
    transcode_profiles: Annotated[list[str], NoDecode] = Field(
        default_factory=lambda: ["360p", "720p", "1080p"]
    )
    hls_segment_seconds: int = 6
    generate_hover_preview: bool = True
    worker_concurrency: int = 2
    enable_transcripts: bool = False
    enable_virus_scan: bool = False

    # --- Library behaviour ---------------------------------------------------
    trash_retention_days: int = 30
    feed_page_size: int = 20
    watch_progress_save_seconds: int = 10
    share_link_default_days: int = 7

    @field_validator(
        "cors_origins", "allowed_video_extensions", "transcode_profiles", mode="before"
    )
    @classmethod
    def split_csv(cls, value):
        # Accept "a,b,c" from .env as well as real lists.
        if isinstance(value, str):
            return [part.strip() for part in value.split(",") if part.strip()]
        return value

    @property
    def max_upload_bytes(self) -> int:
        return self.max_upload_gb * 1024**3

    @property
    def upload_chunk_bytes(self) -> int:
        return self.upload_chunk_mb * 1024**2


@lru_cache
def get_settings() -> Settings:
    return Settings()  # type: ignore[call-arg]  # BaseSettings loads required fields from the environment.
