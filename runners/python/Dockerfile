FROM python:3.11-alpine

RUN apk add --no-cache coreutils

WORKDIR /runner

COPY runners/common/runner-entrypoint.sh /runner/entrypoint.sh
COPY runners/python/runner.sh /runner/runner.sh

RUN chmod 0555 /runner/entrypoint.sh /runner/runner.sh

ENV PYTHONUNBUFFERED=1

ENTRYPOINT ["/runner/runner.sh"]
