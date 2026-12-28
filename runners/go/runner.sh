#!/bin/sh

run() {
  compile go build -o /tmp/program "$CODE_PATH"
  execute /tmp/program
}

. /runner/entrypoint.sh
