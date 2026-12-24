#!/bin/sh

run() {
  timeout "${COMPILE_TIMEOUT_SECONDS}s" g++ -std=c++20 -O2 -o /tmp/program "$CODE_PATH"
  exec timeout "${RUN_TIMEOUT_SECONDS}s" /tmp/program
}

. /runner/entrypoint.sh
