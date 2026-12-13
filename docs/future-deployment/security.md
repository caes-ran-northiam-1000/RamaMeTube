# Security

RamaMETube stores personal videos, notes and journal entries. The design assumes the internet is hostile and other users on the same server must never see your data.

## 1. Threat model

| Threat                                           | Mitigation                                                       |
|--------------------------------------------------|------------------------------------------------------------------|
| Password guessing / credential stuffing          | argon2id, rate limits, lockout, optional 2FA                     |
| Stolen access token                              | 15-minute lifetime, held in memory only                          |
| Stolen refresh token                             | Rotated on use, stored hashed, reuse detection revokes the device|
| One user reading another user's data             | Per-user scoping on every query, 404 for foreign IDs, optional RLS|
| Guessing or sharing stream URLs                  | Signed, short-lived URLs on a private bucket                     |
| Malicious upload (malware, crafted video)        | Type and size validation, ffprobe check, sandboxed workers, optional ClamAV |
| XSS through notes / filenames                    | Markdown sanitized, strict CSP, output encoding                  |
| CSRF                                             | Bearer tokens (not cookies) for the API; SameSite for any cookie |
| Leaked share link                                | Expiry, optional password, revocation, secret stored only as a hash |
| Database or backup theft                         | Hashed secrets, encrypted TOTP secrets, encrypted backups        |
| Lost device                                      | Device list with remote sign-out                                 |

## 2. Authentication

**Passwords**
- Hashed with **argon2id** (suggested starting point: memory 64 MiB, 3 iterations, parallelism 2; tune to about 100-300 ms on your server).
- Minimum length 10. Check against a list of common passwords. No composition rules.
- Never log passwords or tokens.

**Tokens**
- **Access token:** JWT, 15 minutes, signed with `JWT_SECRET`, contains `sub` (user id), `did` (device id), `exp`.
- **Refresh token:** 32 random bytes, 30 days. Only its SHA-256 hash is stored in `devices`.
- **Rotation:** each refresh issues a new refresh token and invalidates the old one. If an old token is presented again, the whole device session is revoked.
- Clients keep the access token in memory. Store the refresh token in secure platform storage. For the web app, an `HttpOnly; Secure; SameSite=Strict` cookie scoped to `/api/auth` is preferred over `localStorage`.

**Two-factor authentication**
- TOTP (RFC 6238, SHA-1, 6 digits, 30 s) compatible with common authenticator apps.
- The TOTP secret is encrypted at the application level before it is stored.
- Ten single-use recovery codes are shown once and stored hashed.
- Disabling 2FA requires the password and a current code.

**Brute-force protection**
- Login and register: 10 requests per minute per IP and per account (Redis counters).
- After 5 consecutive failures, back off exponentially and set `locked_until`.
- Return the same error for "unknown email" and "wrong password".

## 3. Authorization

- The user is derived from the access token, **never** from request parameters.
- Every database query on user-owned data includes `user_id = :current_user`.
- Requests for a resource that exists but belongs to someone else return **404**, not 403, so IDs cannot be probed.
- Object storage keys are built on the server from `users/<public_id>/...`. Client-supplied paths are never used.
- Admin endpoints (user quotas, create users) require `is_admin` and are not exposed in the normal client.
- A test (`tests/test_isolation.py`) must prove that user A cannot read, change, stream, search or share user B's data on **every** endpoint. Add a case whenever an endpoint is added.

## 4. Streaming and storage

- The bucket is **private** (`mc anonymous set none`).
- Playback: `GET /videos/{id}/stream` checks ownership and returns a master playlist URL with a signed token (5 minutes). The API rewrites playlists so each segment URL is individually signed.
- Signed URLs use HMAC with `SIGNED_URL_SECRET`, include the object key and expiry, and are verified in constant time.
- Serve media from a **dedicated hostname** (for example `media.example.com`). Presigned S3 signatures cover the request path, so path-prefix proxying breaks them.
- Set `Cache-Control: private` on playlists. Segments may be cached because their URLs are unguessable and expire.
- Optional: encrypt objects at rest (MinIO SSE or encrypted disks).

## 5. Uploads

- Enforce `MAX_UPLOAD_GB` and the user's remaining quota at `init`, and again when assembling.
- Allow-list extensions (`ALLOWED_VIDEO_EXTENSIONS`) **and** verify the real content with `ffprobe`. Reject files whose streams do not look like video.
- Never use the client filename for storage. Store it only as display text, sanitized (strip path separators and control characters).
- Verify chunk indices and sizes. Verify `Content-MD5` when sent and the whole-file SHA-256 when provided.
- Chunks live outside the web root on the scratch volume. Sessions expire after 24 h.
- Optional ClamAV scan before processing (`--profile scan`).

## 6. Worker and FFmpeg hardening

FFmpeg parses untrusted files, which makes it the largest attack surface.

- Run workers as a **non-root** user with a read-only root filesystem where possible.
- Drop capabilities and set `no-new-privileges`.
- Give the worker **no access to the database admin role** and no access to other users' data beyond the job it is given. Pass IDs, not paths.
- Set CPU, memory and wall-clock limits per job (`timeout` around FFmpeg).
- Disable FFmpeg network protocols for local files (`-protocol_whitelist file,pipe`) to block SSRF via crafted playlists.
- Keep FFmpeg updated.

## 7. Web application hardening

**Headers (set in nginx):**

```
Strict-Transport-Security: max-age=31536000; includeSubDomains
Content-Security-Policy: default-src 'self'; img-src 'self' data: https://media.example.com;
    media-src 'self' blob: https://media.example.com; connect-src 'self' https://media.example.com;
    script-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'
X-Content-Type-Options: nosniff
Referrer-Policy: no-referrer
Permissions-Policy: camera=(), microphone=(), geolocation=()
```

- **Notes and journal:** stored as Markdown. Render with a sanitizer that removes scripts, event handlers and `javascript:` URLs. Never use `dangerouslySetInnerHTML` on unsanitized text.
- **CORS:** allow only `CORS_ORIGINS`. No wildcard with credentials.
- **Share pages** send `X-Robots-Tag: noindex` and `Cache-Control: no-store`.

## 8. Share links

- Token: 32 random bytes, base64url. Only `SHA-256(token)` is stored, so a database leak does not expose working links.
- The full URL is shown **once**, at creation.
- Expiry (default 7 days), optional password (argon2), instant revoke.
- Downloads and notes are off by default.
- Unlock attempts are rate limited.
- Access count and last access are recorded.

## 9. Secrets and configuration

- All secrets come from environment variables or a secret manager. `.env` is git-ignored.
- Generate with `openssl rand -hex 32`. `make env` does this for you.
- Rotate `JWT_SECRET` to sign everyone out. Rotate `SIGNED_URL_SECRET` to invalidate outstanding stream URLs.
- Use a dedicated MinIO access key for the API instead of the root credentials.
- The API fails to start if `JWT_SECRET` or `SIGNED_URL_SECRET` is missing or still `change-me`.

## 10. Network

- Only nginx publishes ports. Postgres, Redis and MinIO are reachable only on the internal Docker network.
- TLS 1.2+ only. Redirect HTTP to HTTPS. Renew certificates automatically.
- Firewall: allow 80/443 (and SSH from known addresses). Nothing else.
- Redis has no password in the default compose because it is not exposed. If you ever expose it or share the network, set `requirepass`.

## 11. Privacy and data ownership

- Face tagging and similar analysis are **off by default** and local only.
- Transcripts are optional and stay on your server.
- **Export:** a full zip of originals and notes at any time.
- **Delete account:** requires the password (and 2FA code). Removes database rows and the user's whole storage prefix. Backups are overwritten within the backup retention window, which should be documented to users.
- Location from video metadata is stored but never shown to anyone except the owner.
- No third-party analytics or trackers.

## 12. Logging, audit and monitoring

- Audit log entries: login success and failure, token reuse, 2FA changes, password change, share created or revoked, export, account deletion.
- Application logs must not contain passwords, tokens, signed URLs or note contents.
- Alert on: repeated failed logins, refresh-token reuse, spikes in 4xx/5xx, disk nearly full, failed transcodes.

## 13. Backups

- Nightly PostgreSQL dump and object-storage sync to a **second location**.
- Encrypt backups (for example `age` or `gpg`) before they leave the server.
- Test a restore at least once a quarter. An untested backup is not a backup.

## 14. Dependency and supply-chain hygiene

- Pin versions. Commit lock files.
- Run `pip-audit` / `npm audit` and image scanning (for example Trivy) in CI.
- Build images from minimal bases, run as non-root, and rebuild regularly for OS patches.

## 15. Pre-launch checklist

- [ ] `.env` has unique random secrets; no `change-me` values remain
- [ ] HTTPS works; HTTP redirects; HSTS enabled
- [ ] Only ports 80/443 are reachable from outside
- [ ] Bucket is private; media served from its own hostname
- [ ] `ALLOW_REGISTRATION=false` unless open sign-up is intended
- [ ] Isolation tests pass for every endpoint
- [ ] Rate limits verified on login and share unlock
- [ ] 2FA enrollment, recovery codes and disable flow tested
- [ ] Upload of a non-video renamed to `.mp4` is rejected
- [ ] Workers run as non-root with resource limits
- [ ] Backups run, are encrypted, and a restore was tested
- [ ] Export and account deletion tested end to end
- [ ] CSP does not break the app and blocks inline scripts
- [ ] Dependency scan has no unresolved high-severity findings

## 16. Reporting a vulnerability

Do not open a public issue. Contact the maintainer privately with steps to reproduce. Aim to acknowledge within 3 days and fix critical issues promptly.
