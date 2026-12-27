#!/bin/sh

run() {
  limit "$RUN_TIMEOUT_SECONDS" python3 "$CODE_PATH"
}

. /runner/entrypoint.sh
