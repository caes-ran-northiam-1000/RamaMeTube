# RamaMETube Architecture

## 1. Goals

- **Personal and private:** one user's library is invisible to everyone else.
- **Anywhere access:** upload once, stream from any device.
- **Efficient streaming:** fast start, seekable, adaptive quality.
- **Simple to run:** one `docker compose up` on a single server, with a clear path to scale out.
- **Portable data:** everything can be exported, and storage is S3-compatible so it can move.

## 2. System overview

```
Browser / Phone / Tablet
          |  HTTPS
          v
        nginx  ---------------------------------+
        /    \                                  |
       v      v                                 v
     web     api (FastAPI) ------------->   MinIO / S3
 (React PWA)   |      \                    users/u_xxx/...
               |       \
               v        v
          PostgreSQL   Redis ---> worker (Celery + FFmpeg)
                         ^           HLS, thumbnails, previews,
                         |           metadata, transcripts
                       beat (scheduled jobs)
```

| Component  | Responsibility                                                              |
|------------|-----------------------------------------------------------------------------|
| nginx      | TLS, gzip, range requests, routing `/` to web and `/api/` to api            |
| web        | React + TypeScript PWA, hls.js player, Canvas UI                            |
| api        | Auth, uploads, feed, streaming, canvas, search, sharing, account            |
| worker     | FFmpeg pipeline and other background jobs                                   |
| beat       | Scheduler: trash purge, stale upload cleanup, backups, expired shares       |
| postgres   | Users, video metadata, canvas, watch state, collections, shares             |
| redis      | Celery broker, rate-limit counters, shuffle cache                           |
| minio / S3 | Videos, renditions, thumbnails, canvas images. Bucket is private            |

## 3. Key principles

1. **Every row and every object belongs to exactly one user.** All queries filter by the authenticated `user_id`. Object keys start with `users/<user_public_id>/`.
2. **The API never trusts client-supplied paths.** Storage keys are built server-side from IDs.
3. **The bucket is private.** Browsers only receive short-lived signed URLs.
4. **Slow work happens in workers**, never in a request.
5. **State lives on the server** (watch progress, favorites, notes), so devices stay in sync.

## 4. Request flows

### 4.1 Login

```
Client                      API                        Postgres / Redis
  | POST /auth/login          |                              |
  |-------------------------->| rate-limit check ----------->| (Redis)
  |                           | load user, verify argon2     |
  |                           | if 2FA: return challenge     |
  |                           | create device row + refresh  |
  | access (15m) + refresh    |<-----------------------------|
  |<--------------------------|                              |
```

- Access token: short-lived JWT, kept in memory by the client.
- Refresh token: opaque random value, stored **hashed** in `devices`, rotated on every use. Reuse of an old refresh token revokes that device.

### 4.2 Resumable upload

```
Client                                API
  | POST /videos/upload/init            |  quota check, create upload_session
  |------------------------------------>|  returns upload_id, chunk_size
  | PUT /videos/upload/{id}?chunk=0     |  write chunk to scratch volume,
  | PUT /videos/upload/{id}?chunk=1     |  mark chunk received
  |   ... (connection drops) ...        |
  | GET /videos/upload/{id}             |  returns chunks already received
  | PUT ...?chunk=7 (continues)         |
  | POST /videos/upload/{id}/done       |  verify all chunks (+ sha256),
  |------------------------------------>|  assemble file, create video row
  | 202 {video_id, status: processing}  |  enqueue process_video
```

- Chunk size defaults to 8 MB (`UPLOAD_CHUNK_MB`).
- Chunks are stored on the shared `upload_tmp` volume, so the worker can read the assembled file.
- Sessions that are not completed expire (default 24 h) and are cleaned up by `beat`.

### 4.3 Processing pipeline

```
process_video(video_id)
  1. virus_scan          (optional)
  2. probe metadata      ffprobe: duration, codec, resolution, EXIF/GPS date
  3. store original      -> users/<u>/videos/<v>/original.<ext>
  4. thumbnails          thumb.jpg (+ sprite for scrubbing, optional)
  5. transcode           360p, 720p, 1080p HLS (skip renditions above source)
  6. hover preview       preview.webm (few seconds, muted)
  7. finalize            status=ready, update users.used_bytes
  8. transcript          (optional, separate low-priority task)
```

Video status machine:

```
uploading --done--> processing --ok--> ready
                        |
                        +--error--> failed (retry button re-queues)
any state --delete--> trashed (deleted_at set, purged after 30 days)
```

### 4.4 Playback

```
Client                         API                         MinIO
  | GET /videos/{id}/stream      |                           |
  |----------------------------->| authorize owner           |
  | StreamInfo: signed master    | resume position           |
  | playlist URL, renditions     |                           |
  |<-----------------------------|                           |
  | GET master.m3u8?token=...    |                           |
  |----------------------------->| verify token, rewrite     |
  | playlists w/ signed URLs     | segment URLs              |
  |<-----------------------------|                           |
  | GET segment (signed URL) ------------------------------->|
  |<---------------------------------------------------------|
  | PUT /videos/{id}/progress every ~10 s                    |
```

- hls.js picks the rendition from measured bandwidth.
- Playlists are rewritten by the API so each segment URL is individually signed and expires quickly. Segment requests go straight to object storage and never touch the API.
- Fallback: a progressive MP4 URL for browsers or files where HLS is unavailable.

### 4.5 Seeded shuffle feed

`GET /feed?mode=shuffle&seed=8431&page=1`

1. If `seed` is missing, the API creates one and returns it.
2. The user's eligible video IDs are shuffled with `random.Random(seed)` and cached in Redis (key `feed:<user>:<seed>`, TTL 1 h).
3. Pages are slices of that cached list, so scrolling never repeats or skips a video.
4. "Reshuffle" requests a new seed.
5. If the cache expired, the list is rebuilt from the same seed. The order is stable as long as the library has not changed.

Personal libraries are small (thousands, not millions), so this is simpler and cheaper than database-level random ordering.

### 4.6 Canvas

- Artefacts (note, memo, journal, checklist, photo card, ...) belong to a video and optionally carry `timestamp_seconds`.
- The player requests the artefact timestamps to draw markers on the progress bar.
- Photo cards: the client captures a frame from the `<video>` element onto a `<canvas>` and uploads it, or asks the server for a frame at `t` (`GET /videos/{id}/frame?t=`).
- Images are stored under `users/<u>/canvas/photocards/`.

## 5. Storage layout (object storage)

```
users/
  u_7f3a91/
    videos/
      v_8fk2q1/
        original.mp4
        hls/
          master.m3u8
          360p/ index.m3u8, seg_00000.ts ...
          720p/ ...
          1080p/ ...
        thumb.jpg
        preview.webm
    canvas/
      photocards/ pc_<id>.jpg
    exports/
      export_<job>.zip
```

Notes and journal text live in PostgreSQL (searchable, transactional), not in JSON files.

## 6. Background jobs

| Task              | Queue       | Trigger               | Notes                                    |
|-------------------|-------------|-----------------------|------------------------------------------|
| process_video     | transcode   | upload `done`         | Chain described in 4.3                   |
| generate_frame    | thumbnails  | API request           | On-demand frame capture                  |
| build_transcript  | default     | after process_video   | Only if `ENABLE_TRANSCRIPTS=true`        |
| build_export      | default     | user request          | Zips originals + notes JSON/Markdown    |
| trash_purge       | default     | beat, daily           | Hard-deletes items past retention        |
| cleanup_uploads   | default     | beat, hourly          | Removes expired upload sessions          |
| expire_shares     | default     | beat, hourly          | Marks expired share links                |
| reconcile_usage   | default     | beat, nightly         | Recomputes `used_bytes` from reality     |
| backup            | default     | beat, nightly         | Database dump + storage sync             |

All tasks must be **idempotent** (safe to run twice) and must record failures on the row they affect.

## 7. Caching

| What                   | Where        | TTL       |
|------------------------|--------------|-----------|
| Shuffle order          | Redis        | 1 hour    |
| Rate-limit counters    | Redis        | 1 minute  |
| Thumbnails / segments  | Browser, CDN | Long, immutable (keys never change) |
| Signed URLs            | n/a          | 5 minutes (playlists), 6 hours max |

## 8. Scaling path

1. **Single server:** the compose stack as shipped.
2. **More transcoding:** run more `worker` replicas or raise `WORKER_CONCURRENCY`.
3. **Offload storage:** point `S3_ENDPOINT_URL` at S3, R2 or Backblaze. Add a CDN in front of segment URLs.
4. **Split services:** run api, worker and web separately (see `infra/k8s`). The API is stateless apart from the scratch volume.
5. **Database:** managed PostgreSQL with backups, and a read replica only if needed.

Chunked uploads currently use a shared scratch volume. When running multiple API replicas, either pin an upload to one replica or switch to S3 multipart upload so no local disk is involved.

## 9. Failure behavior

| Failure                     | Result                                                          |
|-----------------------------|-----------------------------------------------------------------|
| Upload connection drops     | Client resumes from the last received chunk                     |
| Worker crashes mid-transcode| Task is retried; video stays `processing` until it succeeds     |
| Transcode fails repeatedly  | Video becomes `failed`; the original is kept; user can retry    |
| Redis lost                  | Queued jobs may be lost (reconcile task re-queues stuck videos); shuffle cache rebuilds |
| API restart                 | No user-visible impact beyond in-flight requests                |
| Storage full / over quota   | Upload `init` is rejected with a clear error                    |

## 10. Technology choices

| Area        | Choice                    | Why                                                   |
|-------------|---------------------------|-------------------------------------------------------|
| API         | FastAPI                   | Typed, fast, automatic OpenAPI                        |
| Jobs        | Celery + Redis            | Mature, supports queues, retries, scheduling          |
| DB          | PostgreSQL                | Relational integrity, full-text search, JSONB         |
| Storage     | MinIO (S3 API)            | Self-hostable, swappable for any S3 provider          |
| Streaming   | HLS + hls.js              | Adaptive bitrate, seekable, works over plain HTTP     |
| Frontend    | React + Vite PWA          | Installable, offline-capable                          |
| Auth        | JWT + rotating refresh    | Stateless access, revocable sessions                  |
