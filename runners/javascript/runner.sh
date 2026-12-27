#!/bin/sh

run() {
  limit "$RUN_TIMEOUT_SECONDS" node "$CODE_PATH"
}

. /runner/entrypoint.sh
