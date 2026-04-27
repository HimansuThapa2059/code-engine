#!/bin/sh

run() {
  exec timeout "${RUN_TIMEOUT_SECONDS}s" node "$CODE_PATH"
}

. /runner/entrypoint.sh
