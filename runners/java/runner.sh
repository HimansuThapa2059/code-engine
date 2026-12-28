#!/bin/sh

run() {
  compile javac -J-XX:+UseSerialGC -J-XX:TieredStopAtLevel=1 -d /tmp/out "$CODE_PATH"
  execute java -XX:+UseSerialGC -XX:MaxRAMPercentage=70 \
    -XX:OnOutOfMemoryError="echo OUT_OF_MEMORY > /dev/termination-log; kill -9 %p" -cp /tmp/out Main
}

. /runner/entrypoint.sh
