#!/bin/sh

run() {
  execute node --experimental-transform-types --no-warnings "$CODE_PATH"
}

. /runner/entrypoint.sh
