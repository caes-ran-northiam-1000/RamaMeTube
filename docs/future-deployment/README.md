# Phase 2: Future Deployment

Documentation for deploying RamaMETube to production.

**Note:** This is for future reference. Focus on Phase 1 (Local Development) first to build and test the complete application.

## Contents

- **[Deployment Guide](./deployment.md)** - Server requirements, TLS setup, nginx configuration, backups, monitoring, and troubleshooting
- **[Security](./security.md)** - Threat model, authentication, authorization, hardening guidelines, and pre-launch checklist

## When to Use This

You should review this documentation when:

1. The application is fully functional locally
2. You've tested all major features end-to-end
3. You're ready to deploy to a VPS or cloud provider
4. You need to set up TLS certificates and domain configuration

## Quick Overview

Production deployment adds:

- **nginx** for TLS termination, gzip compression, and routing
- **Separate media hostname** (e.g., `media.example.com`) for S3 presigned URL compatibility
- **TLS certificates** via Certbot or a reverse proxy
- **External object storage** option (S3, R2, Backblaze) instead of local MinIO
- **Backup automation** for database and object storage
- **Monitoring and alerts** for system health

The production stack is started with `make up` instead of `make dev`. See the [deployment guide](./deployment.md) for details.
