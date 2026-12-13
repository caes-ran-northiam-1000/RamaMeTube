#!/usr/bin/env bash
# RamaMETube - database migration helper (Alembic).
#
# Usage:
#   ./scripts/migrate.sh                  apply all pending migrations (default)
#   ./scripts/migrate.sh status           show current revision and history
#   ./scripts/migrate.sh down             roll back the last migration
#   ./scripts/migrate.sh new "message"    autogenerate a new revision (dev only)
#
# Migrations run in the one-shot 'migrate' container from docker-compose.yml,
# so they use the same image and environment as the API. 'new' and 'down' run
# in the API container with the dev overrides, which mount ./backend live.

set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$REPO_ROOT"

COMPOSE=(docker compose -f docker-compose.yml)
COMPOSE_DEV=(docker compose -f docker-compose.yml -f docker-compose.dev.yml)

info() { printf '\033[36m==>\033[0m %s\n' "$*"; }
fail() { printf '\033[31merror:\033[0m %s\n' "$*" >&2; exit 1; }

[[ -f .env ]] || fail "No .env found. Run 'make env' first."
docker info >/dev/null 2>&1 || fail "Docker daemon is not running."

cmd="${1:-upgrade}"
case "$cmd" in
    upgrade|"")
        info "Applying migrations (alembic upgrade head)"
        "${COMPOSE[@]}" run --rm migrate
        ;;
    status)
        info "Current revision"
        "${COMPOSE_DEV[@]}" run --rm api alembic current
        info "History"
        "${COMPOSE_DEV[@]}" run --rm api alembic history --verbose
        ;;
    down)
        read -r -p "Roll back the last migration? [y/N] " answer
        [[ "$answer" =~ ^[Yy]$ ]] || { echo "Cancelled."; exit 0; }
        info "Downgrading one revision"
        "${COMPOSE_DEV[@]}" run --rm api alembic downgrade -1
        ;;
    new)
        msg="${2:-}"
        [[ -n "$msg" ]] || fail 'Usage: ./scripts/migrate.sh new "message"'
        info "Generating revision: $msg"
        "${COMPOSE_DEV[@]}" run --rm api alembic revision --autogenerate -m "$msg"
        info "Review the new file in backend/migrations/versions/ before committing it."
        ;;
    *)
        fail "Unknown command '$cmd'. Use: upgrade | status | down | new \"message\""
        ;;
esac
