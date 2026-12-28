#!/bin/sh

set -eu

CODE_PATH="${CODE_DIR:-/tmp}/${CODE_FILE_NAME:-code.txt}"
CPU_TIME_SECONDS="${CPU_TIME_SECONDS:-10}"

# The worker reads this file to know why the program stopped
report() {
  echo "$1" 2>/dev/null > /dev/termination-log || true
}

# Programs that Linux stopped because the pod had no memory left
count_oom_kills() {
  cat /sys/fs/cgroup/memory.events /sys/fs/cgroup/memory/memory.oom_control \
    2>/dev/null | awk '$1 == "oom_kill" { print $2; exit }'
}

check_memory() {
  if [ "$(count_oom_kills)" -gt 0 ] 2>/dev/null; then
    report OUT_OF_MEMORY
  fi
}

# Saves the seconds of CPU time used by the programs that have finished.
# "times" only knows them in this shell, so it can't be used inside $( ).
measure_cpu_time() {
  times > /tmp/.times
  cpu_time=$(awk 'NR == 2 { split($1, u, /[ms]/); split($2, s, /[ms]/)
    print int((u[1] + s[1]) * 60 + u[2] + s[2] + 0.2) }' /tmp/.times)
}

compile() {
  started=$(date +%s)
  code=0
  timeout -k 1s "${COMPILE_TIMEOUT_SECONDS}s" "$@" || code=$?
  [ "$code" -ne 0 ] || return 0

  if [ $(($(date +%s) - started)) -ge "$COMPILE_TIMEOUT_SECONDS" ]; then
    report COMPILE_TIMEOUT
  fi
  check_memory
  exit "$code"
}

# The limit counts the work of the CPU, so waiting for input is free
execute() {
  measure_cpu_time
  before=$cpu_time
  code=0
  (
    ulimit -t "$CPU_TIME_SECONDS"
    exec "$@"
  ) || code=$?
  [ "$code" -ne 0 ] || exit 0

  measure_cpu_time
  if [ "$code" -eq 137 ] &&
    [ $((cpu_time - before)) -ge "$CPU_TIME_SECONDS" ]; then
    report TIMEOUT
  fi
  check_memory
  exit "$code"
}

if ! command -v run >/dev/null 2>&1; then
  echo "Runner image must define a run() function" >&2
  exit 1
fi

# Ctrl+C stops the program, but this script still has to finish
trap : INT

# A process left behind would keep the terminal open
trap 'kill -9 -1 2>/dev/null || true' EXIT

run
