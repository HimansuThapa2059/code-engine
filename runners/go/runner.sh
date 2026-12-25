#!/bin/sh

run() {
  timeout "${COMPILE_TIMEOUT_SECONDS}s" go build -o /tmp/program "$CODE_PATH"
  exec timeout "${RUN_TIMEOUT_SECONDS}s" /tmp/program
}

. /runner/entrypoint.sh
