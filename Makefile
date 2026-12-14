# RamaMETube - common tasks
#
#   make help      list all commands
#   make env       create .env with fresh random secrets
#   make dev       start the development stack with live reload
#   make up        start the production-style stack

SHELL := /bin/bash
.DEFAULT_GOAL := help

COMPOSE     ?= docker compose
COMPOSE_DEV := $(COMPOSE) -f docker-compose.yml -f docker-compose.dev.yml

# Services started by `make dev` (nginx is intentionally left out).
DEV_SERVICES := postgres redis minio minio-init migrate api worker beat web

.PHONY: help env dev dev-d dev-down up down build logs ps restart \
	    migrate migration downgrade seed admin \
	    test test-backend test-frontend lint fmt \
	    shell psql backup-db clean

# ---------------------------------------------------------------------------
# Help
# ---------------------------------------------------------------------------
help: ## Show this help
	@awk 'BEGIN {FS = ":.*?## "} /^[a-zA-Z0-9_-]+:.*?## / {printf "  \033[36m%-16s\033[0m %s\n", $$1, $$2}' $(MAKEFILE_LIST)

# ---------------------------------------------------------------------------
# Setup
# ---------------------------------------------------------------------------
env: ## Create .env from .env.example with fresh random secrets
	@if [ -f .env ]; then \
	    echo ".env already exists, leaving it alone."; \
	else \
	    cp .env.example .env && chmod 600 .env && \
	    sed -i.bak "s|^JWT_SECRET=.*|JWT_SECRET=$$(openssl rand -hex 32)|" .env && \
	    sed -i.bak "s|^SIGNED_URL_SECRET=.*|SIGNED_URL_SECRET=$$(openssl rand -hex 32)|" .env && \
	    sed -i.bak "s|^POSTGRES_PASSWORD=.*|POSTGRES_PASSWORD=$$(openssl rand -hex 16)|" .env && \
	    sed -i.bak "s|^MINIO_ROOT_PASSWORD=.*|MINIO_ROOT_PASSWORD=$$(openssl rand -hex 16)|" .env && \
	    sed -i.bak "s|^MINIO_APP_PASSWORD=.*|MINIO_APP_PASSWORD=$$(openssl rand -hex 24)|" .env && \
	    sed -i.bak "s|^GRAFANA_ADMIN_PASSWORD=.*|GRAFANA_ADMIN_PASSWORD=$$(openssl rand -hex 24)|" .env && \
	    rm -f .env.bak && \
	    echo "Created .env with fresh secrets. Review it before first run."; \
	fi

# ---------------------------------------------------------------------------
# Run
# ---------------------------------------------------------------------------
dev: ## Start the dev stack in the foreground (live reload)
	$(COMPOSE_DEV) up --build $(DEV_SERVICES)

dev-d: ## Start the dev stack in the background
	$(COMPOSE_DEV) up -d --build $(DEV_SERVICES)

dev-down: ## Stop the dev stack
	$(COMPOSE_DEV) down --remove-orphans

up: ## Start the production-style stack (detached)
	$(COMPOSE) up -d --build

down: ## Stop the production-style stack
	$(COMPOSE) down --remove-orphans

build: ## Build all images
	$(COMPOSE) build

restart: ## Restart one service: make restart s=api
	$(COMPOSE) restart $(s)

logs: ## Follow logs: make logs  or  make logs s=worker
	$(COMPOSE) logs -f --tail=100 $(s)

ps: ## Show running containers
	$(COMPOSE) ps


native-install: ## Install native macOS dependencies and configure hybrid mode
	./scripts/native-install.sh hybrid

native-start: ## Start native app processes with Docker-backed data services
	./scripts/native-start.sh hybrid

native-stop: ## Stop hybrid services without deleting Docker volumes
	./scripts/native-stop.sh hybrid

native-health: ## Check the hybrid development services
	./scripts/native-health.sh hybrid

control-center: ## Launch the desktop Control Center in development
	cd control-center && npm install && npm start

control-center-mac: ## Package the macOS Control Center as DMG and ZIP
	cd control-center && npm install && npm run package:mac

# ---------------------------------------------------------------------------
# Database
# ---------------------------------------------------------------------------
migrate: ## Apply database migrations
	$(COMPOSE_DEV) run --rm migrate

migration: ## Create a migration: make migration m="add tags table"
	@test -n "$(m)" || (echo 'Usage: make migration m="message"'; exit 1)
	$(COMPOSE_DEV) run --rm api alembic revision --autogenerate -m "$(m)"

downgrade: ## Roll back the last migration
	$(COMPOSE_DEV) run --rm api alembic downgrade -1

seed: ## Load demo data (dev only)
	$(COMPOSE_DEV) run --rm api python scripts/seed_demo_data.py

admin: ## Create an admin user (interactive)
	$(COMPOSE_DEV) run --rm api python scripts/create_admin.py

# ---------------------------------------------------------------------------
# Quality
# ---------------------------------------------------------------------------
test: test-backend test-frontend ## Run all tests

test-backend: ## Run backend tests
	$(COMPOSE_DEV) exec -T postgres sh -c 'psql -U "$$POSTGRES_USER" -d "$$POSTGRES_DB" -lqt | cut -d "|" -f 1 | grep -qw ramametube_test || createdb -U "$$POSTGRES_USER" ramametube_test'
	$(COMPOSE_DEV) run --rm api pytest -q

test-frontend: ## Run frontend tests
	$(COMPOSE_DEV) run --rm web npm test -- --run

lint: ## Lint backend and frontend
	$(COMPOSE_DEV) run --rm api ruff check .
	$(COMPOSE_DEV) run --rm web npm run lint

fmt: ## Auto-format backend and frontend
	$(COMPOSE_DEV) run --rm api sh -c "ruff check --fix . && ruff format ."
	$(COMPOSE_DEV) run --rm web npm run format

# ---------------------------------------------------------------------------
# Utilities
# ---------------------------------------------------------------------------
shell: ## Open a shell inside the API container
	$(COMPOSE_DEV) run --rm api bash

psql: ## Open psql on the running database
	$(COMPOSE) exec postgres sh -c 'psql -U "$$POSTGRES_USER" "$$POSTGRES_DB"'

backup-db: ## Create an encrypted database backup (set AGE_RECIPIENT or GPG_PASSPHRASE_FILE)
	@AGE_RECIPIENT="$(AGE_RECIPIENT)" GPG_PASSPHRASE_FILE="$(GPG_PASSPHRASE_FILE)" BACKUP_DIR="$(or $(BACKUP_DIR),./backups/ramametube)" ./infra/backup/backup.sh

clean: ## DELETE all containers AND data volumes (asks first)
	@read -p "This permanently deletes the database, videos and all stored data. Type 'yes' to continue: " a; \
	if [ "$$a" = "yes" ]; then \
	    $(COMPOSE_DEV) down -v --remove-orphans; \
	else \
	    echo "Aborted."; \
	fi

.PHONY: native-install native-start native-stop native-health control-center control-center-mac
