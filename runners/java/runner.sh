#!/bin/sh

run() {
  limit "$COMPILE_TIMEOUT_SECONDS" javac -J-XX:+UseSerialGC -J-XX:TieredStopAtLevel=1 -d /tmp/out "$CODE_PATH"
  limit "$RUN_TIMEOUT_SECONDS" java -XX:+UseSerialGC -XX:MaxRAMPercentage=70 \
    -XX:OnOutOfMemoryError="echo OUT_OF_MEMORY > /dev/termination-log; kill -9 %p" -cp /tmp/out Main
}

. /runner/entrypoint.sh
