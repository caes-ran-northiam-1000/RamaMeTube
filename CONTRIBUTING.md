# Contributing to RamaMeTube

Thanks for helping improve RamaMeTube. The project is a private, self-hosted video library with a React/TypeScript frontend, FastAPI backend, background media processing, and optional native macOS tooling.

## Development setup

Choose one of the supported workflows; both keep the frontend on port **7000**.

### Hybrid macOS

Run the API, worker, scheduler, and Vite frontend natively while Docker Compose provides PostgreSQL, Redis, and MinIO:

```bash
./scripts/native-install.sh hybrid
./scripts/native-start.sh hybrid
./scripts/native-health.sh hybrid
```

Open the app at http://localhost:7000 and the API docs at http://localhost:8000/docs.

Stop services without deleting data:

```bash
./scripts/native-stop.sh hybrid
```

### Docker

```bash
./scripts/dev-setup.sh
make dev-d
make ps
make logs
make dev-down
```

The development stack retains named volumes when stopped. Do not use `docker compose down -v` or `make clean` unless you intentionally want to delete local databases and uploaded media.

## Project layout

- `frontend/`: React, TypeScript, Vite, PWA, client state, and Vitest tests.
- `backend/`: FastAPI routes, SQLAlchemy models, Alembic migrations, services, and pytest tests.
- `control-center/`: Electron macOS desktop Control Center.
- `scripts/`: setup, native lifecycle, health, and data utilities.
- `infra/`: Docker, storage, monitoring, backup, and deployment templates.
- `docs/`: product, API, schema, security, and deployment references.

## Quality checks

Run the frontend checks from `frontend/`:

```bash
npm ci
npm run typecheck
npm test
npm run build
```

Run backend checks from `backend/` in the configured Python environment:

```bash
ruff check .
mypy app
pytest -q
alembic upgrade head
alembic check
```

The GitHub Actions workflow runs backend lint, typing, tests, migration checks, frontend typechecking/tests/build, desktop packaging, and container image builds. It runs for pushes and pull requests to the configured branches and can also be started manually from the Actions tab.


## Frontend design and experience

Read [`docs/frontend-experience.md`](docs/frontend-experience.md) before making broad visual changes. Keep design tokens centralised, preserve keyboard and screen-reader support, and check both mobile and desktop layouts in Light, Dark and System appearance modes.

## Engineering guidelines

- Keep existing user media and database volumes intact. Schema changes must use reviewed Alembic migrations.
- Keep secrets in local environment files or a secret manager. Never commit `.env`, credentials, access tokens, or real user media.
- Enforce ownership and authorization in backend services, not only in frontend controls.
- Keep APIs typed and return the established error envelope. Update API tests when changing response behavior.
- Make long-running upload, playback, and processing states explicit: loading, retry, cancellation, failure, and recovery should all be represented.
- Prefer small accessible controls, keyboard support, reduced-motion compatibility, and layouts that work on narrow screens.
- Add regression tests for bug fixes. Avoid weakening tests to make a failing change pass.
- Keep network calls cancellable where a view or user action may abandon the operation.
- Do not add dependencies without a concrete need; prefer the existing stack and lockfiles.

## Pull requests

Describe the user-visible change, the affected API or data model, and the checks run. Include screenshots for significant interface changes. Call out migrations, new environment variables, operational impacts, and any behavior that needs manual verification.
