#!/bin/sh
set -e

CODE_FILE="/tmp/main.js"
STDOUT_FILE="/tmp/stdout.txt"
STDERR_FILE="/tmp/stderr.txt"

echo "$USER_CODE_B64" | base64 -d > "$CODE_FILE"

timeout "${EXEC_TIMEOUT_SECONDS}s" node "$CODE_FILE" \
  > >(head -c "$MAX_OUTPUT_BYTES" > "$STDOUT_FILE") \
  2> >(head -c "$MAX_OUTPUT_BYTES" > "$STDERR_FILE") || true
