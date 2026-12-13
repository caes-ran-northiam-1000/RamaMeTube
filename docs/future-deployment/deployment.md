# Deployment Guide

## 1. Choose a setup

| Setup                    | Good for                             | Notes                                          |
|--------------------------|--------------------------------------|------------------------------------------------|
| Local machine (dev)      | Building and testing                 | `make dev`                                     |
| Single VPS or home server| Personal or family use               | Docker Compose, described below                |
| Managed storage + VPS    | More space, less disk management     | Point `S3_ENDPOINT_URL` at S3, R2 or Backblaze |
| Kubernetes               | Many users, horizontal scaling       | Manifests in `infra/k8s`                       |

## 2. Server requirements

| Resource | Minimum (1-3 users)         | Comfortable                              |
|----------|-----------------------------|------------------------------------------|
| CPU      | 2 cores                     | 4+ cores (transcoding is CPU heavy)      |
| RAM      | 4 GB                        | 8 GB                                     |
| Disk     | Library size x 2.5          | Library size x 3 plus room for backups   |
| OS       | Linux with Docker 24+ and Compose v2 | Same                            |

Disk rule of thumb: originals plus roughly 1.0-1.5x more for 360p/720p/1080p renditions, plus trash and exports.

Transcoding speed depends on CPU. A 1-hour 1080p video can take from 10 minutes to over an hour on a small server. Uploads stay playable only after processing finishes, so size `WORKER_CONCURRENCY` accordingly.

## 3. Prepare the server

1. Install Docker and Docker Compose v2.
2. Point DNS at the server:
   - `ramametube.example.com` for the app and API
   - `media.example.com` for video segments and images
3. Open ports 80 and 443 only.
4. Create a non-root user for deployment.

## 4. Get the code and configure

```bash
git clone <your-repo-url> ramametube
cd ramametube
make env          # creates .env with fresh random secrets
```

Edit `.env`:

```
ENVIRONMENT=production
PUBLIC_BASE_URL=https://ramametube.example.com
CORS_ORIGINS=https://ramametube.example.com
S3_PUBLIC_URL=https://media.example.com
ALLOW_REGISTRATION=false      # after you create your accounts
DEFAULT_QUOTA_GB=50
WORKER_CONCURRENCY=2
```

## 5. TLS certificates

Pick one:

**A. Certbot on the host**

```bash
sudo certbot certonly --standalone -d ramametube.example.com -d media.example.com
cp /etc/letsencrypt/live/ramametube.example.com/fullchain.pem infra/nginx/certs/
cp /etc/letsencrypt/live/ramametube.example.com/privkey.pem   infra/nginx/certs/
```

Renew automatically and reload nginx after renewal (`docker compose exec nginx nginx -s reload`).

**B. Put Caddy, Traefik or a Cloudflare tunnel in front** and let it handle TLS. In that case nginx can listen on plain HTTP behind it.

## 6. nginx essentials

The real file lives in `infra/nginx/`. These are the settings that matter for a video app:

```nginx
# app + api host
server {
    listen 443 ssl http2;
    server_name ramametube.example.com;

    ssl_certificate     /etc/nginx/certs/fullchain.pem;
    ssl_certificate_key /etc/nginx/certs/privkey.pem;

    # large chunked uploads: do not buffer them to disk in nginx
    client_max_body_size 64m;          # a bit above UPLOAD_CHUNK_MB
    proxy_request_buffering off;

    location /api/ {
        proxy_pass http://api:8000/;   # trailing slash strips /api
        proxy_set_header Host              $host;
        proxy_set_header X-Real-IP         $remote_addr;
        proxy_set_header X-Forwarded-For   $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 300s;
    }

    location / {
        proxy_pass http://web:80;
    }
}

# media host: MinIO behind its own hostname (required for presigned URLs)
server {
    listen 443 ssl http2;
    server_name media.example.com;

    ssl_certificate     /etc/nginx/certs/fullchain.pem;
    ssl_certificate_key /etc/nginx/certs/privkey.pem;

    location / {
        proxy_pass http://minio:9000;
        proxy_set_header Host $http_host;      # must match what was signed
        proxy_buffering off;                   # stream large files
        proxy_request_buffering off;
        proxy_http_version 1.1;
        proxy_set_header Connection "";
        add_header Access-Control-Allow-Origin "https://ramametube.example.com" always;
    }
}

server {
    listen 80;
    server_name ramametube.example.com media.example.com;
    return 301 https://$host$request_uri;
}
```

Why a separate media hostname: S3 presigned URLs include the request path in the signature. If nginx rewrites `/storage/...` to `/...`, MinIO rejects the signature. A dedicated hostname keeps the path identical.

## 7. First start

```bash
make up                     # builds images and starts everything
make ps                     # all services should be "running" / "healthy"
make logs s=api             # watch for errors
make admin                  # create your admin user
```

Open `https://ramametube.example.com`, log in, upload a short test video, and confirm that:

- the upload completes and the video moves from "processing" to "ready"
- playback starts quickly and seeking works
- notes can be added and jump back to their timestamps
- the thumbnail and hover preview appear in the grid

## 8. Updating

```bash
git pull
make build
make up            # recreates changed containers; the migrate job runs automatically
make logs s=api
```

Rollback: check out the previous tag, `make up`. If a migration must be undone first, run `make downgrade` **before** switching code (take a backup first).

## 9. Backups

What to back up:

| Data                      | How                                                            |
|---------------------------|----------------------------------------------------------------|
| PostgreSQL                | `make backup-db` nightly (cron), copy off-server               |
| Object storage (videos)   | `mc mirror` to a second location, or provider-side replication |
| `.env`                    | Store separately in a password manager. Without the secrets, signed data and TOTP secrets cannot be read |

Example cron on the host:

```
15 3 * * *  cd /opt/ramametube && make backup-db
45 3 * * *  docker run --rm --network ramametube_internal -v /backup/media:/backup \
              minio/mc sh -c "mc alias set src http://minio:9000 $MINIO_ROOT_USER $MINIO_ROOT_PASSWORD && mc mirror --overwrite src/ramametube /backup"
```

Restore test (do this before you need it):

```bash
gunzip -c backups/db-YYYYMMDD-HHMMSS.sql.gz | docker compose exec -T postgres sh -c 'psql -U "$POSTGRES_USER" "$POSTGRES_DB"'
```

Renditions can be regenerated from originals, so if space is tight, back up originals only.

## 10. Monitoring

- `GET /api/health` for uptime checks.
- `docker compose ps` and `make logs`.
- Watch: disk usage of the `miniodata` and `pgdata` volumes, worker queue length, failed videos, 5xx rate.
- Prometheus and Grafana configs are in `infra/monitoring/`. Start with three alerts: disk above 85%, failed transcodes, API down.

## 11. Scaling and tuning

| Symptom                             | Action                                                           |
|-------------------------------------|------------------------------------------------------------------|
| Processing queue is slow            | Raise `WORKER_CONCURRENCY` or add worker replicas / CPU          |
| Server runs out of RAM during encode| Lower concurrency; limit worker memory                           |
| Disk filling up                     | Delete renditions (Settings, Storage), empty trash, add disk, or move to S3 |
| Slow streaming for remote viewers   | Put a CDN in front of `media.example.com`                        |
| Many users                          | Move PostgreSQL to a managed service, store media on S3/R2, run multiple API replicas (use S3 multipart for uploads) |

Add worker replicas: `docker compose up -d --scale worker=3`.

## 12. Using external object storage

1. Create a private bucket and an access key with access only to that bucket.
2. In `docker-compose.yml`, change `S3_ENDPOINT_URL`, `S3_ACCESS_KEY`, `S3_SECRET_KEY`, `S3_REGION`.
3. Set `S3_PUBLIC_URL` to the provider's public endpoint or your CDN hostname.
4. Remove the `minio` and `minio-init` services.
5. Configure CORS on the bucket to allow your app origin (`GET`, `HEAD`).

## 13. Moving to another server

1. Stop writes: `make down`.
2. Copy `.env`, a database dump and the object storage (or just point the new server at the same bucket).
3. On the new server: `make env` is **not** needed; place the old `.env`. Run `make up`, then restore the database dump.
4. Update DNS.

## 14. Troubleshooting

| Problem                                      | Likely cause and fix                                              |
|----------------------------------------------|-------------------------------------------------------------------|
| `make up` fails with "Set JWT_SECRET"        | Run `make env` or fill in `.env`                                  |
| API unhealthy, logs mention the database     | Wrong `POSTGRES_*` values; remove the volume only if you have no data |
| Upload stalls at the same chunk              | nginx `client_max_body_size` too small or proxy timeouts          |
| Video stuck in "processing"                  | `make logs s=worker`; check FFmpeg errors, disk space, memory     |
| Playback fails with 403 on segments          | Clock skew or wrong `S3_PUBLIC_URL` / Host header on media server |
| Playback works on Wi-Fi but not mobile data  | Media hostname blocked by CORS or mixed content; check HTTPS      |
| Seeking is slow                              | Proxy buffering enabled on the media host; set `proxy_buffering off` |
| "Signature does not match" from MinIO        | Path prefix on the media URL, or Host header not forwarded        |
| Out of disk                                  | See section 11; also check `upload_tmp` and Docker image cache (`docker system df`) |

## 15. Production checklist

- [ ] DNS for app and media hostnames
- [ ] TLS certificates installed and renewal automated
- [ ] `.env` reviewed (no `change-me`), backed up securely
- [ ] `PUBLIC_BASE_URL`, `CORS_ORIGINS`, `S3_PUBLIC_URL` use https and the right hosts
- [ ] Firewall allows only 80/443 (and SSH from trusted IPs)
- [ ] Admin account created; open registration decided
- [ ] Test video uploaded, processed, played, seeked
- [ ] Backups scheduled; restore tested
- [ ] Monitoring and disk alerts in place
- [ ] Security checklist in `security.md` completed
