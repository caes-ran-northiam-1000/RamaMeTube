#!/usr/bin/env bash
# RamaMETube - export your own data (originals, canvas notes, journal,
# photo cards) through the API's full-export job.
#
# Uses the same endpoints as the app:
#   POST /auth/login           get an access token
#   POST /storage/export       start an export job (202)
#   GET  /storage/export/{id}  poll until status is 'ready'
# then downloads the signed download_url into ./exports/.
#
# Notes:
#   - Accounts with two-factor enabled get a 2FA challenge from /auth/login;
#     this script does not handle that step and will stop with a message.
#   - Download URLs expire (see expires_at), so run the script again if one lapses.
#
# Usage:
#   ./scripts/export-user-data.sh [email]
#   API_URL=http://localhost:8000 ./scripts/export-user-data.sh you@example.com

set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$REPO_ROOT"

API_URL="${API_URL:-http://localhost:8000}"
API_PREFIX="${API_PREFIX:-}"            # set to /api behind nginx
OUT_DIR="${OUT_DIR:-$REPO_ROOT/exports}"
POLL_SECONDS="${POLL_SECONDS:-5}"
POLL_TIMEOUT="${POLL_TIMEOUT:-1800}"    # 30 minutes

info() { printf '\033[36m==>\033[0m %s\n' "$*" >&2; }
fail() { printf '\033[31merror:\033[0m %s\n' "$*" >&2; exit 1; }

for tool in curl python3; do
    command -v "$tool" >/dev/null 2>&1 || fail "$tool is required."
done

BASE="${API_URL%/}${API_PREFIX}"

# Read a top-level JSON field from stdin. Prints empty string if missing.
json_field() {
    python3 -c 'import json,sys
try:
    v = json.load(sys.stdin).get(sys.argv[1])
    print("" if v is None else v)
except Exception:
    print("")' "$1"
}

# 1. Credentials ------------------------------------------------------------
email="${1:-}"
[[ -n "$email" ]] || read -r -p "Email: " email
read -r -s -p "Password: " password; echo

# 2. Log in -----------------------------------------------------------------
info "Logging in"
login_body="$(python3 -c 'import json,sys; print(json.dumps({"email": sys.argv[1], "password": sys.argv[2]}))' \
    "$email" "$password")"
unset password

login_resp="$(curl -sS -X POST "$BASE/auth/login" \
    -H 'Content-Type: application/json' \
    --data-binary "$login_body")" || fail "Could not reach $BASE/auth/login"

token="$(printf '%s' "$login_resp" | json_field access_token)"
[[ -n "$token" ]] || fail "Login failed, or two-factor is enabled on this account (not supported here)."

auth=(-H "Authorization: Bearer $token")

# 3. Start the export -------------------------------------------------------
info "Starting export job"
job_resp="$(curl -sS -X POST "$BASE/storage/export" "${auth[@]}")" \
    || fail "Could not start the export job."
job_id="$(printf '%s' "$job_resp" | json_field id)"
[[ -n "$job_id" ]] || fail "No job id in response: $job_resp"

# 4. Poll until ready -------------------------------------------------------
info "Export job $job_id: waiting for it to finish"
deadline=$((SECONDS + POLL_TIMEOUT))
while :; do
    job_resp="$(curl -sS "$BASE/storage/export/$job_id" "${auth[@]}")" \
        || fail "Could not check export status."
    status="$(printf '%s' "$job_resp" | json_field status)"
    case "$status" in
        ready)  break ;;
        failed|expired) fail "Export ended with status '$status'." ;;
        queued|running|"") printf '    status: %s\r' "${status:-unknown}" >&2 ;;
        *) printf '    status: %s\r' "$status" >&2 ;;
    esac
    (( SECONDS < deadline )) || fail "Export did not finish within ${POLL_TIMEOUT}s."
    sleep "$POLL_SECONDS"
done
echo >&2

download_url="$(printf '%s' "$job_resp" | json_field download_url)"
[[ -n "$download_url" ]] || fail "Export is ready but no download_url was returned."
expires_at="$(printf '%s' "$job_resp" | json_field expires_at)"

# 5. Download ---------------------------------------------------------------
mkdir -p "$OUT_DIR"
stamp="$(date +%Y%m%d-%H%M%S)"
dest="$OUT_DIR/ramametube-export-$stamp.zip"

info "Downloading to $dest"
# The download URL is signed and already carries its own authorization,
# so the bearer token is not sent here.
curl -fL --progress-bar -o "$dest" "$download_url" \
    || { rm -f "$dest"; fail "Download failed. The link may have expired${expires_at:+ at $expires_at}."; }

# 6. Verify -----------------------------------------------------------------
python3 -c 'import sys,zipfile
with zipfile.ZipFile(sys.argv[1]) as z:
    bad = z.testzip()
    if bad: sys.exit("corrupt entry: " + bad)' "$dest" \
    || fail "Downloaded archive failed its integrity check."

info "Done: $dest"
