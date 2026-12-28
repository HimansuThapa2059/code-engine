#!/bin/sh

run() {
  compile g++ -std=c++20 -O2 -o /tmp/program "$CODE_PATH"
  execute /tmp/program
}

. /runner/entrypoint.sh
