#!/usr/bin/env python3
"""Configure native or hybrid local development while preserving existing credentials."""
from __future__ import annotations
import argparse
import os
import secrets
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
ENV_FILE = ROOT / ".env"
EXAMPLE_FILE = ROOT / ".env.example"

def read_env() -> dict[str, str]:
    values: dict[str, str] = {}
    if ENV_FILE.exists():
        for line in ENV_FILE.read_text(encoding="utf-8").splitlines():
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, value = line.split("=", 1)
            values[key.strip()] = value.split(" #", 1)[0].strip().strip("\"'")
    return values

def update_env(updates: dict[str, str]) -> None:
    content = ENV_FILE.read_text(encoding="utf-8") if ENV_FILE.exists() else EXAMPLE_FILE.read_text(encoding="utf-8")
    lines = content.splitlines()
    remaining = dict(updates)
    output: list[str] = []
    for line in lines:
        if not line.lstrip().startswith("#") and "=" in line:
            key = line.split("=", 1)[0].strip()
            if key in remaining:
                output.append(f"{key}={remaining.pop(key)}")
                continue
        output.append(line)
    if remaining:
        if output and output[-1].strip():
            output.append("")
        output.extend(f"{key}={value}" for key, value in remaining.items())
    fd, temporary = tempfile.mkstemp(prefix=".env.", dir=ROOT, text=True)
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as handle:
            handle.write("\n".join(output) + "\n")
        os.chmod(temporary, 0o600)
        os.replace(temporary, ENV_FILE)
    finally:
        if os.path.exists(temporary):
            os.unlink(temporary)

def configure(mode: str) -> dict[str, str]:
    existed = ENV_FILE.exists()
    existing = read_env()
    def keep_or_generate(key: str, size: int = 32) -> str:
        return existing[key] if key in existing else secrets.token_hex(size)

    common = {
        "ENVIRONMENT": "development",
        "LOG_LEVEL": "debug",
        "PUBLIC_BASE_URL": "http://localhost:7000",
        "CORS_ORIGINS": "http://localhost:7000",
        "API_ROOT_PATH": "",
        "ENABLE_DEV_LOGIN": "true",
        "JWT_SECRET": keep_or_generate("JWT_SECRET"),
        "SIGNED_URL_SECRET": keep_or_generate("SIGNED_URL_SECRET"),
    }
    if not existed:
        common.update({
            "POSTGRES_PASSWORD": keep_or_generate("POSTGRES_PASSWORD", 24),
            "MINIO_ROOT_PASSWORD": keep_or_generate("MINIO_ROOT_PASSWORD", 24),
            "MINIO_APP_PASSWORD": keep_or_generate("MINIO_APP_PASSWORD", 24),
        })

    if mode == "native":
        local_root = existing.get("LOCAL_STORAGE_ROOT", "")
        if not local_root or local_root == "/storage":
            local_root = str(ROOT / "storage")
        common.update({
            "DATABASE_URL": "postgresql+psycopg:///ramametube",
            "REDIS_URL": "redis://localhost:6379/0",
            "CELERY_BROKER_URL": "redis://localhost:6379/1",
            "CELERY_RESULT_BACKEND": "redis://localhost:6379/2",
            "STORAGE_BACKEND": "local",
            "LOCAL_STORAGE_ROOT": local_root,
        })
        Path(local_root).expanduser().mkdir(parents=True, exist_ok=True)
    elif mode == "hybrid":
        username = existing.get("POSTGRES_USER", "ramametube")
        password = existing.get("POSTGRES_PASSWORD", "")
        database = existing.get("POSTGRES_DB", "ramametube")
        app_user = existing.get("MINIO_APP_USER", "ramametube-app")
        app_password = existing.get("MINIO_APP_PASSWORD", "")
        if not password or not app_password:
            raise RuntimeError("POSTGRES_PASSWORD and MINIO_APP_PASSWORD must be set in .env. Run make env.")
        common.update({
            "DATABASE_URL": f"postgresql+psycopg://{username}:{password}@127.0.0.1:5432/{database}",
            "REDIS_URL": "redis://127.0.0.1:6379/0",
            "CELERY_BROKER_URL": "redis://127.0.0.1:6379/1",
            "CELERY_RESULT_BACKEND": "redis://127.0.0.1:6379/2",
            "STORAGE_BACKEND": "s3",
            "S3_ENDPOINT_URL": "http://127.0.0.1:9000",
            "S3_PUBLIC_URL": "http://localhost:9000",
            "S3_ACCESS_KEY": app_user,
            "S3_SECRET_KEY": app_password,
        })
    elif mode != "docker":
        raise ValueError(f"Unsupported mode: {mode}")

    update_env(common)
    os.chmod(ENV_FILE, 0o600)
    return common

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--mode", choices=("native", "hybrid", "docker"), default="hybrid")
    args = parser.parse_args()
    values = configure(args.mode)
    print(f"Configured {ENV_FILE} for {args.mode} development.")
    print("Frontend: http://localhost:7000")
    if args.mode == "native":
        print(f"Local media storage: {values['LOCAL_STORAGE_ROOT']}")
    elif args.mode == "hybrid":
        print("PostgreSQL, Redis and MinIO use existing Docker Compose development volumes.")
    print("Existing .env credentials are preserved; .env permissions are set to 600.")
