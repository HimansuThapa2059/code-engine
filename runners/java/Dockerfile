FROM eclipse-temurin:25-jdk-noble

WORKDIR /runner

COPY runners/common/runner-entrypoint.sh /runner/entrypoint.sh
COPY runners/java/runner.sh /runner/runner.sh

RUN chmod 0555 /runner/entrypoint.sh /runner/runner.sh

ENTRYPOINT ["/runner/runner.sh"]
