#!/usr/bin/env bash
# RamaMETube - first-time local development setup.
#
# Creates .env with fresh secrets, starts the dev stack in the background,
# waits for PostgreSQL to accept connections, applies migrations and
# prints where everything is running.
#
# Usage: ./scripts/dev-setup.sh

set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$REPO_ROOT"

COMPOSE_DEV=(docker compose -f docker-compose.yml -f docker-compose.dev.yml)
WAIT_SECONDS="${WAIT_SECONDS:-60}"

info() { printf '\033[36m==>\033[0m %s\n' "$*"; }
fail() { printf '\033[31merror:\033[0m %s\n' "$*" >&2; exit 1; }

# 1. Preflight checks -------------------------------------------------------
command -v docker >/dev/null 2>&1 || fail "Docker is not installed."
docker compose version >/dev/null 2>&1 || fail "Docker Compose v2 is required."
command -v make >/dev/null 2>&1 || fail "GNU Make is not installed."
command -v openssl >/dev/null 2>&1 || fail "openssl is required (used by 'make env')."
docker info >/dev/null 2>&1 || fail "Docker daemon is not running."

# Report host-port conflicts before Compose tries to bind them.
check_port() {
    local port="$1"
    if command -v lsof >/dev/null 2>&1 && lsof -nP -iTCP:"$port" -sTCP:LISTEN >/dev/null 2>&1; then
        info "Port $port is already in use:"
        lsof -nP -iTCP:"$port" -sTCP:LISTEN || true
    fi
}

for required_port in 7000 8000 5432 6379 9000 9001; do
    check_port "$required_port"
done

# 2. Configuration ----------------------------------------------------------
info "Preparing .env"
make env

# 3. Start the dev stack ----------------------------------------------------
info "Starting the dev stack (detached, with build)"
make dev-d

# 4. Wait for PostgreSQL ----------------------------------------------------
info "Waiting for PostgreSQL (up to ${WAIT_SECONDS}s)"
deadline=$((SECONDS + WAIT_SECONDS))
until "${COMPOSE_DEV[@]}" exec -T postgres \
        sh -c 'pg_isready -U "$POSTGRES_USER" -d "$POSTGRES_DB"' >/dev/null 2>&1; do
    if (( SECONDS >= deadline )); then
        "${COMPOSE_DEV[@]}" logs --tail=50 postgres || true
        fail "PostgreSQL did not become ready in ${WAIT_SECONDS}s."
    fi
    sleep 2
done

# 5. Migrations -------------------------------------------------------------
info "Applying database migrations"
make migrate

# 6. Summary ----------------------------------------------------------------
cat <<'EOF'

RamaMETube dev stack is running.

  App            http://localhost:7000
  API + docs     http://localhost:8000/docs
  MinIO console  http://localhost:9001

Next steps:
  make admin     create an administrative user
  make logs      follow the development logs
  make dev-down  stop the stack without deleting stored data
EOF
