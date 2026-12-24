FROM node:24-alpine

RUN apk add --no-cache coreutils

WORKDIR /runner

COPY runners/common/runner-entrypoint.sh /runner/entrypoint.sh
COPY runners/typescript/runner.sh /runner/runner.sh

RUN chmod 0555 /runner/entrypoint.sh /runner/runner.sh

ENV NODE_ENV=production

ENTRYPOINT ["/runner/runner.sh"]
