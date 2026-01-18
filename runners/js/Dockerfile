FROM node:24-alpine

# Install coreutils to get stdbuf
RUN apk add --no-cache coreutils

RUN adduser -D sandbox

RUN mkdir -p /home/sandbox && chown -R sandbox:sandbox /home/sandbox

WORKDIR /home/sandbox
COPY run.sh /run.sh
RUN chmod +x /run.sh

USER sandbox
ENTRYPOINT ["/bin/sh", "/run.sh"]