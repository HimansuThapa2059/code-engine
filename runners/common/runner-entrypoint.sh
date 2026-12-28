#!/bin/sh

set -eu

CODE_DIR="${CODE_DIR:-/tmp}"
CODE_FILE_NAME="${CODE_FILE_NAME:-code.txt}"
CODE_PATH="${CODE_DIR}/${CODE_FILE_NAME}"
RUN_TIMEOUT_SECONDS="${RUN_TIMEOUT_SECONDS:-10}"

mkdir -p "$CODE_DIR"

# The code arrives on stdin as one line of base64
head -n 1 | base64 -d > "$CODE_PATH"

# The worker reads this file to know why the program stopped
report() {
  echo "$1" 2>/dev/null > /dev/termination-log || true
}

# Programs that Linux stopped because the pod had no memory left
count_oom_kills() {
  cat /sys/fs/cgroup/memory.events /sys/fs/cgroup/memory/memory.oom_control \
    2>/dev/null | awk '$1 == "oom_kill" { print $2; exit }'
}

# Usage: limit <seconds> <command>
limit() {
  seconds="$1"
  shift
  started=$(date +%s)
  code=0
  timeout -k 1s "${seconds}s" "$@" || code=$?

  if [ "$code" -ne 0 ] && [ $(($(date +%s) - started)) -ge "$seconds" ]; then
    case "$code" in
      124 | 137 | 143) report TIMEOUT ;;
    esac
  fi

  if [ "$code" -ne 0 ] && [ "$(count_oom_kills)" -gt 0 ] 2>/dev/null; then
    report OUT_OF_MEMORY
  fi

  [ "$code" -eq 0 ] || exit "$code"
}

if ! command -v run >/dev/null 2>&1; then
  echo "Runner image must define a run() function" >&2
  exit 1
fi

# A process left behind would keep the output open
trap 'kill -9 -1 2>/dev/null || true' EXIT

run < /dev/null 2>&1
