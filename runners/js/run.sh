#!/bin/sh
set -e

: "${EXEC_TIMEOUT_SECONDS:=5}"
: "${MAX_OUTPUT_BYTES:=20000}"

CODE_FILE="/tmp/main.js"

echo "$USER_CODE_B64" | base64 -d > "$CODE_FILE"

timeout "${EXEC_TIMEOUT_SECONDS}s" \
  stdbuf -oL -eL \
  node "$CODE_FILE" 2>&1 | head -c "$MAX_OUTPUT_BYTES" || true