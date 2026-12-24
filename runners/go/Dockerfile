FROM golang:1.27-alpine

RUN apk add --no-cache coreutils

ENV CGO_ENABLED=0
ENV GOTOOLCHAIN=local
ENV GOCACHE=/opt/go-cache

# Compile the standard library once so user code builds fast
RUN go build std && chmod -R a+rX /opt/go-cache

WORKDIR /runner

COPY runners/common/runner-entrypoint.sh /runner/entrypoint.sh
COPY runners/go/runner.sh /runner/runner.sh

RUN chmod 0555 /runner/entrypoint.sh /runner/runner.sh

ENTRYPOINT ["/runner/runner.sh"]
