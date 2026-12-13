# syntax=docker/dockerfile:1.7
FROM python:3.12-slim AS base

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1

RUN apt-get update \
 && apt-get install -y --no-install-recommends ffmpeg libmagic1 curl \
 && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Hatchling needs the packages present before it builds the application wheel.
COPY pyproject.toml ./
COPY app ./app
COPY workers ./workers
RUN pip install --upgrade pip \
 && pip install .

COPY alembic.ini ./
COPY migrations ./migrations
COPY scripts ./scripts

RUN useradd --create-home --uid 10001 ramametube \
 && mkdir -p /var/tmp/ramametube \
 && chown -R ramametube:ramametube /app /var/tmp/ramametube

EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD curl -fsS http://localhost:8000/health || exit 1

# Development-only layer; production builds stop at the final `prod` stage.
FROM base AS dev
USER root
RUN pip install '.[dev]'
USER ramametube

FROM base AS prod
USER ramametube
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", "--proxy-headers", "--forwarded-allow-ips", "*"]
