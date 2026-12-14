#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
MODE="hybrid"
if [ "$#" -gt 0 ]; then MODE="$1"; fi
python3 "$ROOT/scripts/native_control.py" install --mode "$MODE"
python3 "$ROOT/scripts/native_control.py" configure --mode "$MODE"
