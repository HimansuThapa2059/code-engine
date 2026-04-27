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

if ! command -v run >/dev/null 2>&1; then
  echo "Runner image must define a run() function" >&2
  exit 1
fi

run
