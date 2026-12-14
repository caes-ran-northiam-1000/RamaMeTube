# RamaMeTube Control Center (macOS)

Standalone Electron desktop application for installing, starting, stopping, restarting and checking the RamaMeTube development environment.

## Build on a Mac

Requires Node.js 22 and npm. From the repository root:

    cd control-center
    npm ci
    npm run package:mac

The DMG and ZIP app bundle are written to control-center/release/. Open the DMG and move RamaMeTube Control Center to Applications.

For development without packaging, run npm start from this directory.

The first launch asks you to select the RamaMeTube repository folder. The folder must contain scripts/native_control.py and docker-compose.dev.yml. The selected path and preferred runtime mode are stored in the app's private user settings, not in the repository.

## Dashboard and diagnostics

The dashboard detects whether the app services are running in Docker, Hybrid or Native mode, then refreshes health and resource samples every 15 seconds. CPU and memory figures come from Docker's live container statistics or the tracked native processes; host disk figures describe the volume containing the checkout, not RamaMeTube media usage. Resource charts keep a short in-memory sample history for the current app session.

Service cards expose recent logs. Docker/Hybrid infrastructure logs come from Compose; Native database/cache logs are managed by Homebrew and are not displayed here. The Control Center redacts common credential and signed-URL patterns before showing logs, but logs can still contain sensitive application data; do not copy them into public reports without reviewing them.

The preferred runtime mode is persisted separately from the detected active mode. Stop and restart target the detected running mode when one exists. Start uses the preferred mode.

## Database backups and restore

Backups use the repository's encrypted `infra/backup/backup.sh` workflow. They contain PostgreSQL data only; media objects are not included. Configure an encryption recipient/passphrase in the environment before launching the Control Center:

- `AGE_RECIPIENT` and the `age` program to create age-encrypted backups.
- Or `GPG_PASSPHRASE_FILE` and `gpg` to create GPG-encrypted backups.
- To restore an `.age` archive, also set `AGE_IDENTITY_FILE` to a readable private identity file. GPG restore uses `GPG_PASSPHRASE_FILE`.

The default location is `backups/ramametube`; set `BACKUP_DIR` to use another directory. Control Center backups do not automatically prune older archives. Restore is available only in Hybrid or Docker mode. It first creates a new encrypted safety backup, loads the selected archive into a temporary database, checks for RamaMeTube schema tables, then swaps databases. The former database is retained with a timestamped rollback name; it is not automatically deleted. Restore requires explicit confirmation in the desktop app and does not change media storage. Keep encryption keys separate from the backup files.

## Runtime modes

- **Hybrid (recommended):** Electron and the API/worker/scheduler/Vite frontend run natively. PostgreSQL, Redis and MinIO run in Docker Compose, reusing this checkout's existing named volumes. This is the best option for retaining an existing Docker development database and uploaded media.
- **Native:** Homebrew PostgreSQL 16, Redis and FFmpeg run locally; app processes run natively and media is stored in the project storage directory. This is a separate data store; it does not import or delete Docker volumes.
- **Docker:** the existing complete Docker Compose development stack runs in containers.

Hybrid and Docker modes require Docker Desktop installed and running. Native mode uses Homebrew.

## Project safety

The control center runs only allowlisted lifecycle actions in scripts/native_control.py; it does not expose an arbitrary shell terminal. It does not run docker compose down -v, clear storage, drop databases or overwrite the project tree. Stop actions retain Compose named volumes and local media.

Local services are exposed on loopback. Frontend: http://127.0.0.1:7000, API docs: http://127.0.0.1:8000/docs, optional MinIO console: http://127.0.0.1:9001. On macOS, AirPlay Receiver can occupy IPv6 `localhost:7000`; the IPv4 loopback address avoids that conflict.
