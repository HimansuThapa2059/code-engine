#!/bin/sh

run() {
  timeout "${COMPILE_TIMEOUT_SECONDS}s" javac -J-XX:+UseSerialGC -J-XX:TieredStopAtLevel=1 -d /tmp/out "$CODE_PATH"
  exec timeout "${RUN_TIMEOUT_SECONDS}s" java -XX:+UseSerialGC -XX:MaxRAMPercentage=70 \
    -XX:OnOutOfMemoryError="kill -9 %p" -cp /tmp/out Main
}

. /runner/entrypoint.sh
