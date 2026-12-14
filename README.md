# RamaMeTube

Your personal video library with a YouTube-style interface.

RamaMeTube is a private, self-hosted video library. It combines resumable uploads, adaptive HLS playback, a shuffle feed, collections, search, and a per-video Canvas for notes, journals, checklists, and photo cards. It is designed to run locally first; the production and Kubernetes files are deployment templates that require your own domains, certificates, storage class, and secrets.

The full product and system design lives in [`docs/RamaMeTubeDesign.md`](docs/RamaMeTubeDesign.md).

## What is included

- **Private accounts and device sessions**, with Argon2 password hashing, short-lived access tokens, refresh-token rotation, and optional TOTP two-factor authentication.
- **Resumable uploads** with chunk handling, storage quotas, and duplicate detection.
- **Persistent upload recovery** remembers the upload queue and keeps selected files in browser-local IndexedDB. A reload can resume from the server's acknowledged chunks; reselect the same file if browser storage has been cleared or is unavailable.
- **Adaptive video playback** through FFmpeg-generated HLS renditions, thumbnails, and previews.
- **Transcript browsing** with searchable, timestamped lines that jump directly to the matching moment. Automatic speech transcription is optional and disabled by default; generated transcripts are shown when available.
- **Library and discovery** with grid/list views, seeded shuffle feed, favorites, collections, and search.
- **Keyboard-first workspace** with a global quick-action palette, reusable recent searches, appearance controls, and responsive desktop/mobile navigation.
- **Canvas** notes, memos, journal entries, checklists, and photo cards linked to videos and timestamps.
- **Privacy controls** including share links, trash recovery, device management, and data export.
- **Installable frontend PWA** with a basic offline app shell.
- **Background processing** using Celery and Redis; PostgreSQL stores user and library metadata; MinIO provides private object storage.


### Frontend shortcuts

- **Command or Control + K** opens Quick Actions from anywhere in the signed-in workspace.
- **/** opens the same palette when focus is not inside a text field.
- **Arrow keys** move through palette actions, **Enter** selects, and **Escape** closes it.
- **R** reshuffles the home feed while the Shuffle/For you feed is active.

The library also offers grid and compact list views. Search includes reusable recent queries, while the appearance control cycles between System, Light and Dark.

## Docker development requirements

1. Install **Docker Desktop for Mac** and launch it. Wait until Docker Desktop reports that its engine is running.
2. Make sure the `docker compose` command works in Terminal. Docker Desktop includes Compose v2.
3. Make sure `make` and `openssl` are available. They are usually present on macOS; install missing tools with Homebrew:

   ```bash
   brew install make openssl
   ```

No local Python or Node installation is required for the Docker-based development workflow. The containers provide Python, Node, PostgreSQL, Redis, MinIO, and FFmpeg.

## Hybrid and native macOS development

For a hybrid setup, run the application processes directly on macOS while reusing the existing Docker Compose database, cache and media volumes. This keeps the current Docker-backed PostgreSQL and MinIO data in place.

Install the native toolchain and configure hybrid mode:

~~~bash
./scripts/native-install.sh hybrid
~~~

Start, check and stop the hybrid stack:

~~~bash
./scripts/native-start.sh hybrid
./scripts/native-health.sh hybrid
./scripts/native-stop.sh hybrid
~~~

Open the app at http://127.0.0.1:7000, API docs at http://127.0.0.1:8000/docs, and MinIO console at http://127.0.0.1:9001. Hybrid mode reuses this checkout's existing Compose named volumes; its stop command never deletes them.

The development stack supports both `localhost` and IPv4 loopback origins. On macOS, AirPlay Receiver can claim IPv6 `localhost:7000`; use `127.0.0.1` if that address shows an AirPlay/AirTunes response.

The standalone macOS desktop dashboard is documented in [control-center/](control-center/README.md). Build its DMG/ZIP with:

~~~bash
cd control-center
npm install
npm run package:mac
~~~

The dashboard offers Hybrid, Native-only, and Docker modes, service lifecycle controls, health status, local service links and logs. Native-only mode uses Homebrew PostgreSQL/Redis and local media storage; it is a separate data store and does not automatically import Docker volume data. Select Docker mode to run the existing complete container stack. Never use docker compose down -v unless you explicitly intend to delete persistent volumes.

## Docker first run on a Mac

Open Terminal and move into the extracted project directory:

```bash
cd ~/Downloads/RamaMeTube
```

Create `.env` with randomly generated secrets, build the images, and start the development stack:

```bash
./scripts/dev-setup.sh
```

The first build can take several minutes because Docker needs to download the base images and install dependencies. The script waits for PostgreSQL and applies the database migrations before printing the local URLs.

Open the app:

| Service | URL |
|---|---|
| RamaMeTube app | http://127.0.0.1:7000 |
| API docs (development only) | http://localhost:8000/docs |
| MinIO console | http://localhost:9001 |

The MinIO root username and password are in your local `.env` file (`MINIO_ROOT_USER` and `MINIO_ROOT_PASSWORD`). Keep `.env` private; do not commit or share it.

For local development, set `DEV_LOGIN_EMAIL` in `.env` to your account email. The development-only **Dev** button on the sign-in page creates a local session for that account without putting a password in frontend code. The API port is bound to loopback, and the shortcut is disabled outside development. Accounts with two-factor authentication must use normal sign-in.

### Create your first account

Registration is enabled by default. Open the app and create an account. Alternatively, to use the interactive admin helper from Terminal:

```bash
make admin
```

For sample content, run:

```bash
make seed
```

## Daily use

Start the stack in the foreground (logs remain in this Terminal):

```bash
make dev
```

Or start it in the background:

```bash
make dev-d
```

Follow logs, then stop the stack when finished:

```bash
make logs
make dev-down
```

Useful commands:

| Command | What it does |
|---|---|
| `make help` | List available commands |
| `make env` | Create `.env` if it does not exist |
| `make dev` | Build and start the live-reload development stack |
| `make dev-d` | Start the development stack in the background |
| `make dev-down` | Stop development containers without deleting volumes |
| `make logs s=api` | Follow logs for one service |
| `make ps` | Show container status |
| `make migrate` | Apply database migrations |
| `make migration m="add tags"` | Generate a migration from model changes; review it before use |
| `make test` | Run backend and frontend tests in the development containers |
| `make lint` | Run backend lint and frontend TypeScript checks |
| `make fmt` | Format backend and frontend source |
| `make psql` | Open a PostgreSQL shell |
| `AGE_RECIPIENT=age1... make backup-db` | Create an encrypted database backup; requires `age` |

`make clean` removes Docker volumes, including the database and uploaded videos. It asks for confirmation, but treat it as destructive.

### Encrypted backups

The backup helper refuses to write an unencrypted database dump. Install `age`, create a key pair with `age-keygen`, and keep the private key somewhere safe:

```bash
brew install age
age-keygen -o ~/ramametube-backup-key.txt
# Use the public age1... recipient printed by age-keygen:
AGE_RECIPIENT="age1..." make backup-db
```

The encrypted backup is placed under `./backups/ramametube` by default. To decrypt a backup later, use the matching private key with `age -d -i ~/ramametube-backup-key.txt backup-file.age | gunzip`. Back up the private key separately; the encrypted archive is not recoverable without it. Optional media mirroring is documented in `infra/backup/backup.sh` and is explicitly unencrypted.



### Upload recovery and local file retention

The upload queue is remembered in this browser. While an upload is unfinished, its selected file is stored locally in IndexedDB and the server remains the source of truth for received chunks. The file is not copied into the cloud until the normal upload request sends its chunks. Signing out clears the local upload queue and retained file data. Browser privacy settings, quota limits, or clearing site data can remove local copies; when that happens, choose the original file again (its name and size, plus its modified time when available, must match) to continue. Server upload sessions expire after 24 hours of inactivity; retrying an expired session starts a fresh upload from the beginning.

## Configuration and data

Settings are documented in [`.env.example`](.env.example). The setup script generates `JWT_SECRET`, `SIGNED_URL_SECRET`, PostgreSQL credentials, and separate MinIO application credentials in `.env`.

The local stack publishes PostgreSQL on `localhost:5432`, Redis on `localhost:6379`, and MinIO on `localhost:9000` / `localhost:9001` for development. These services are not published by the production Compose file. Uploaded media lives in Docker volumes and is retained when you run `make dev-down`.

### Optional monitoring

Start the Prometheus and Grafana profile after the app is running:

```bash
docker compose --profile monitoring up -d prometheus grafana
```

Prometheus is available at `http://localhost:9090` and Grafana at `http://localhost:3000`. Grafana's admin password is generated into `.env` by `make env`; these ports bind only to the local machine. Stop the optional services with `docker compose --profile monitoring stop prometheus grafana`.

## Project structure

```text
RamaMeTube/
├── backend/          FastAPI application, SQLAlchemy models, Celery workers, migrations, tests
├── frontend/         React + TypeScript + Vite PWA
├── infra/            PostgreSQL, MinIO, nginx, monitoring, backup, Kubernetes templates
├── scripts/          Local setup, migration, and export helpers
├── docs/             Product design, API, schema, security, and deployment notes
├── docker-compose.yml
├── docker-compose.dev.yml
└── Makefile
```

## Production and Kubernetes notes

The default local workflow does not use nginx or TLS. Do not run `make up` on a fresh local checkout: the production-style stack expects you to replace the example hostnames, provide matching TLS certificates in `infra/nginx/certs/`, and review production secrets and storage settings first.

The Kubernetes manifests are starting templates, not a turnkey cluster installer. Before applying them, set the backend and frontend image tags, create the `ramametube-secrets` Secret out of band, configure a `ReadWriteMany` StorageClass for the upload scratch PVC, and provide a `minio` Service backed by MinIO or a compatible S3 endpoint. Install ingress-nginx and cert-manager and replace `ramametube.example.com` and `media.example.com` with your real hostnames. Run the migration Job before rolling out the API.

For the longer deployment guidance, see [`docs/future-deployment/deployment.md`](docs/future-deployment/deployment.md) and [`docs/future-deployment/security.md`](docs/future-deployment/security.md).

## Verification

The repository includes backend API/service tests and frontend utility tests. Run them with `make test` after the development containers have built. Container-based tests require Docker Desktop and internet access for the initial image and dependency downloads.

## License

No license has been selected yet. Add a `LICENSE` file before publicly distributing or accepting contributions to the project.
