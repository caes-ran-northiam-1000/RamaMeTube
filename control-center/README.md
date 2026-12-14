# RamaMeTube Control Center (macOS)

Standalone Electron desktop application for installing, starting, stopping, restarting and checking the RamaMeTube development environment.

## Build on a Mac

Requires Node.js 22 and npm. From the repository root:

    cd control-center
    npm install
    npm run package:mac

The DMG and ZIP app bundle are written to control-center/release/. Open the DMG and move RamaMeTube Control Center to Applications.

For development without packaging, run npm start from this directory.

The first launch asks you to select the RamaMeTube repository folder. The folder must contain scripts/native_control.py and docker-compose.dev.yml. The selected path is stored in the app's private user settings, not in the repository.

## Runtime modes

- **Hybrid (recommended):** Electron and the API/worker/scheduler/Vite frontend run natively. PostgreSQL, Redis and MinIO run in Docker Compose, reusing this checkout's existing named volumes. This is the best option for retaining an existing Docker development database and uploaded media.
- **Native:** Homebrew PostgreSQL 16, Redis and FFmpeg run locally; app processes run natively and media is stored in the project storage directory. This is a separate data store; it does not import or delete Docker volumes.
- **Docker:** the existing complete Docker Compose development stack runs in containers.

Hybrid and Docker modes require Docker Desktop installed and running. Native mode uses Homebrew.

## Project safety

The control center runs only allowlisted lifecycle actions in scripts/native_control.py; it does not expose an arbitrary shell terminal. It does not run docker compose down -v, clear storage, drop databases or overwrite the project tree. Stop actions retain Compose named volumes and local media.

Local services are exposed on loopback. Frontend: http://127.0.0.1:7000, API docs: http://127.0.0.1:8000/docs, optional MinIO console: http://127.0.0.1:9001. On macOS, AirPlay Receiver can occupy IPv6 `localhost:7000`; the IPv4 loopback address avoids that conflict.
