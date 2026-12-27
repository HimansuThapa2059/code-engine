#!/bin/sh

set -eu

CODE_DIR="${CODE_DIR:-/tmp}"
CODE_FILE_NAME="${CODE_FILE_NAME:-code.txt}"
CODE_PATH="${CODE_DIR}/${CODE_FILE_NAME}"
RUN_TIMEOUT_SECONDS="${RUN_TIMEOUT_SECONDS:-10}"

mkdir -p "$CODE_DIR"

if [ -z "${USER_CODE_B64:-}" ]; then
  echo "USER_CODE_B64 is required" >&2
  exit 1
fi

printf '%s' "$USER_CODE_B64" | base64 -d > "$CODE_PATH"

# The worker reads this file to know why the program stopped
report() {
  echo "$1" 2>/dev/null > /dev/termination-log || true
}

# Usage: limit <seconds> <command>
limit() {
  seconds="$1"
  shift
  started=$(date +%s)
  code=0
  timeout -k 1s "${seconds}s" "$@" || code=$?

  if [ "$code" -ne 0 ] && [ $(($(date +%s) - started)) -ge "$seconds" ]; then
    case "$code" in
      124 | 137 | 143) report TIMEOUT ;;
    esac
  fi

  [ "$code" -eq 0 ] || exit "$code"
}

if ! command -v run >/dev/null 2>&1; then
  echo "Runner image must define a run() function" >&2
  exit 1
fi

run
