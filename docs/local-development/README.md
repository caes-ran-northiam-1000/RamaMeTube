# Phase 1: Local Development and Testing

Documentation for building and testing RamaMETube on a single machine.

## Contents

- **[Architecture](./architecture.md)** - System architecture, request flows, background jobs, caching, and scaling considerations
- **[API Specification](./api-spec.yaml)** - Complete OpenAPI specification for all API endpoints
- **[Database Schema](./database-schema.md)** - PostgreSQL schema, entity relationships, and important queries
- **[Mockups](./mockups/)** - Visual references and clickable HTML mockup of the UI

## Development Setup

For hybrid macOS development (native API/worker/frontend with Docker-backed persistence), see [Native and Hybrid Development](../native-development/README.md). The standalone macOS desktop dashboard is documented in [Control Center](../../control-center/README.md).

See the main [README.md](../../README.md) for quick start:

```bash
make env      # Create .env with secrets
make dev      # Start all services with live reload
```

Then open:
- App: http://localhost:7000
- API docs: http://localhost:8000/docs
- MinIO console: http://localhost:9001

For one-click local sign-in, set `DEV_LOGIN_EMAIL` in `.env` to an existing account email, then use **Dev** on the sign-in page. This development-only shortcut does not store a password in frontend code. The API is published on loopback only; two-factor-enabled accounts still require regular sign-in.

## Key Concepts

- **Per-user isolation:** Every row and object belongs to exactly one user
- **Signed URLs:** Streaming uses short-lived signed URLs for security
- **Chunked uploads:** Large files are sent in chunks and can resume after connection drops
- **HLS transcoding:** Videos are converted to multiple qualities (360p/720p/1080p) for adaptive streaming
- **Seeded shuffle:** Random feed stays stable while scrolling (no repeats or skips)
- **Canvas panel:** Notes, memos, journal entries, and photo cards tied to video timestamps
