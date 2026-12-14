#!/usr/bin/env bash
# RamaMETube - nightly backup: PostgreSQL dump (+ optional media mirror).
# Every dump is encrypted before it is written. The script refuses to run
# without an encryption key, because security.md requires encrypted backups.
#
# Cron (host), from deployment.md section 9:
#   15 3 * * *  cd /opt/ramametube && ./infra/backup/backup.sh
#
# Environment:
#   BACKUP_DIR            default: /backup/ramametube
#   AGE_RECIPIENT         age public key (age1...). Preferred.
#   GPG_PASSPHRASE_FILE   alternative: file with a passphrase (symmetric gpg)
#   RETENTION_DAYS        default: 14
#   SKIP_RETENTION        yes|no, default: no
#   MIRROR_MEDIA          yes|no, default: no
#                         Media mirror is written UNENCRYPTED. Enable only if the
#                         backup disk is itself encrypted.

set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$REPO_ROOT"

BACKUP_DIR="${BACKUP_DIR:-/backup/ramametube}"
RETENTION_DAYS="${RETENTION_DAYS:-14}"
MIRROR_MEDIA="${MIRROR_MEDIA:-no}"
NETWORK="ramametube_internal"   # compose project name + network

log()  { printf '%s %s\n' "$(date -Is)" "$*"; }
fail() { log "ERROR: $*" >&2; exit 1; }

[[ -f .env ]] || fail "No .env in $REPO_ROOT."
command -v docker >/dev/null || fail "docker is not installed."

# Use a key-based encryption method, or stop.
if [[ -n "${AGE_RECIPIENT:-}" ]]; then
    command -v age >/dev/null || fail "AGE_RECIPIENT is set but 'age' is not installed."
    encrypt() { age -r "$AGE_RECIPIENT"; }
    ext="age"
elif [[ -n "${GPG_PASSPHRASE_FILE:-}" ]]; then
    [[ -r "$GPG_PASSPHRASE_FILE" ]] || fail "Cannot read $GPG_PASSPHRASE_FILE."
    command -v gpg >/dev/null || fail "GPG_PASSPHRASE_FILE is set but 'gpg' is not installed."
    encrypt() {
        gpg --batch --yes --pinentry-mode loopback \
            --passphrase-file "$GPG_PASSPHRASE_FILE" \
            --symmetric --cipher-algo AES256
    }
    ext="gpg"
else
    fail "Set AGE_RECIPIENT or GPG_PASSPHRASE_FILE. Refusing to write unencrypted backups."
fi

stamp="$(date +%Y%m%d-%H%M%S)"
db_dir="$BACKUP_DIR/db"
mkdir -p "$db_dir"
db_file="$db_dir/db-$stamp.sql.gz.$ext"

# 1. Database dump (pipefail makes a failed pg_dump fail the whole pipe) ----
log "Dumping PostgreSQL -> $db_file"
docker compose exec -T postgres \
    sh -c 'pg_dump -U "$POSTGRES_USER" "$POSTGRES_DB"' \
    | gzip -9 \
    | encrypt > "$db_file.partial"

[[ -s "$db_file.partial" ]] || fail "Dump is empty; not keeping it."
mv "$db_file.partial" "$db_file"
log "Database backup written ($(du -h "$db_file" | cut -f1))"

# 2. Media mirror (optional) ------------------------------------------------
if [[ "$MIRROR_MEDIA" == "yes" ]]; then
    media_dir="$BACKUP_DIR/media"
    mkdir -p "$media_dir"
    log "Mirroring object storage -> $media_dir"
    docker run --rm --network "$NETWORK" \
        --env-file .env \
        -v "$media_dir:/backup" \
        minio/mc sh -c '
            mc alias set src http://minio:9000 "$MINIO_ROOT_USER" "$MINIO_ROOT_PASSWORD" &&
            mc mirror --overwrite src/"$S3_BUCKET" /backup'
    log "Media mirror finished"
fi

# 3. Retention --------------------------------------------------------------
if [[ "${SKIP_RETENTION:-no}" == "yes" ]]; then
    log "Skipping backup retention cleanup (SKIP_RETENTION=yes)"
else
    log "Removing database backups older than $RETENTION_DAYS days"
    find "$db_dir" -type f -name 'db-*.sql.gz.*' -mtime +"$RETENTION_DAYS" -print -delete
fi

log "Backup complete"
