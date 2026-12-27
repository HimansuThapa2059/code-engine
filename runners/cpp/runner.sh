#!/bin/sh

run() {
  limit "$COMPILE_TIMEOUT_SECONDS" g++ -std=c++20 -O2 -o /tmp/program "$CODE_PATH"
  limit "$RUN_TIMEOUT_SECONDS" /tmp/program
}

. /runner/entrypoint.sh
