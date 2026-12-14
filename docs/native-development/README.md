# Native and Hybrid Development

RamaMeTube supports three local development layouts. The recommended layout for an existing checkout is **Hybrid**: keep the API, Celery worker/scheduler and Vite frontend on macOS, while Docker Compose provides PostgreSQL, Redis and MinIO.

## Choose a runtime

| Mode | App processes | Database / queue | Video object storage | Data continuity |
|---|---|---|---|---|
| Hybrid (recommended) | Native macOS | Existing Compose PostgreSQL and Redis volumes | Existing Compose MinIO volume | Reuses the checkout's Docker-backed app data |
| Native | Native macOS | Homebrew PostgreSQL and Redis | Project-local storage directory | Separate native data store |
| Docker | Compose containers | Existing Compose volumes | Existing Compose MinIO volume | Same data volumes as Hybrid |

Hybrid and Docker mode both depend on Docker Desktop. Native-only mode needs Homebrew, but does not require Docker Desktop. Do not run two modes at once: they bind the same local ports.

## Hybrid first run

Run these commands from the repository root on macOS:

    ./scripts/native-install.sh hybrid
    ./scripts/native-start.sh hybrid
    ./scripts/native-health.sh hybrid

Open http://127.0.0.1:7000. API documentation is at http://127.0.0.1:8000/docs; MinIO's console is at http://127.0.0.1:9001.

The first start creates or updates the private .env file, installs backend dependencies into backend/.venv, installs frontend dependencies, applies Alembic migrations and starts API, worker, scheduler and frontend processes. The process records and logs are kept under .ramametube-dev/.

To stop the app and its hybrid data services:

    ./scripts/native-stop.sh hybrid

This uses docker compose stop for the database/cache/object-store containers and retains named volumes. It never runs down -v, removes stored media, resets the database or deletes project data.

## Native-only first run

Run:

    ./scripts/native-install.sh native
    ./scripts/native-start.sh native
    ./scripts/native-health.sh native

Native mode installs Homebrew Python 3.12, Node 22, PostgreSQL 16, Redis and FFmpeg. It initializes a local PostgreSQL database named ramametube if it does not exist, uses Redis on localhost, and writes new media under the project storage/ directory (unless an existing custom LOCAL_STORAGE_ROOT is configured).

Native-only uses a different PostgreSQL database and storage backend from the Compose volumes. Existing Docker data is not deleted, but is not automatically imported into the native data store. To continue using the existing Docker database and uploads, select Hybrid or Docker.

## Full Docker mode

The existing Compose development stack remains available:

    ./scripts/dev-setup.sh

Or use the lifecycle wrappers:

    ./scripts/native-start.sh docker
    ./scripts/native-health.sh docker
    ./scripts/native-stop.sh docker

The app is exposed at http://127.0.0.1:7000. Compose binds development service ports to loopback so database/cache/media ports are not exposed to the local network. On macOS, AirPlay Receiver can occupy IPv6 `localhost:7000`; the IPv4 loopback URL avoids that conflict.

## Environment and secrets

The configuration helper creates .env from .env.example only when the file is absent. On a fresh setup it generates the required application and infrastructure secrets. On an existing setup it preserves credential values, because PostgreSQL and MinIO volumes may have been initialized with them. It writes the file with owner-only permissions (0600).

Do not commit .env. Keep it backed up securely. When using Hybrid, the values from POSTGRES_USER, POSTGRES_PASSWORD, POSTGRES_DB, MINIO_APP_USER and MINIO_APP_PASSWORD are used by the native backend to connect to the existing Compose services.

## Standalone macOS Control Center

See [Control Center documentation](../../control-center/README.md) for dashboard behavior, safe backup/restore requirements, and desktop app development. Build a DMG and ZIP bundle with:

    cd control-center
    npm ci
    npm run package:mac

The desktop dashboard supports all three modes, install/configure, start/stop/restart, live health and CPU/memory/disk statistics, recent service logs, local endpoints, and encrypted PostgreSQL backup/restore. It detects the currently running mode separately from the preferred mode and requires explicit confirmation before a restore.

## Lifecycle commands

The same actions can be run directly through the Python controller:

    python3 scripts/native_control.py install --mode hybrid
    python3 scripts/native_control.py configure --mode hybrid
    python3 scripts/native_control.py start --mode hybrid
    python3 scripts/native_control.py status --mode hybrid
    python3 scripts/native_control.py overview --mode hybrid
    python3 scripts/native_control.py logs --service api --mode hybrid
    python3 scripts/native_control.py stop --mode hybrid

The root Makefile also exposes native-install, native-start, native-stop, native-health, control-center and control-center-mac.
