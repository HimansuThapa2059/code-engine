#!/bin/sh

run() {
  exec timeout "${RUN_TIMEOUT_SECONDS}s" node --experimental-transform-types --no-warnings "$CODE_PATH"
}

. /runner/entrypoint.sh
