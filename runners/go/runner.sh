#!/bin/sh

run() {
  limit "$COMPILE_TIMEOUT_SECONDS" go build -o /tmp/program "$CODE_PATH"
  limit "$RUN_TIMEOUT_SECONDS" /tmp/program
}

. /runner/entrypoint.sh
