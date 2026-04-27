#!/bin/sh

run() {
  exec timeout "${RUN_TIMEOUT_SECONDS}s" python3 "$CODE_PATH"
}

. /runner/entrypoint.sh
