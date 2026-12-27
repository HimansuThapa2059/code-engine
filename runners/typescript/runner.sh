#!/bin/sh

run() {
  limit "$RUN_TIMEOUT_SECONDS" node --experimental-transform-types --no-warnings "$CODE_PATH"
}

. /runner/entrypoint.sh
