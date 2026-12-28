FROM ubuntu:24.04

RUN apt-get update && apt-get install -y --no-install-recommends g++ \
    && rm -rf /var/lib/apt/lists/*

# Compile the biggest header once so user code builds fast.
# It is only used with the same options as in runner.sh.
RUN header="$(echo '#include <bits/stdc++.h>' | g++ -std=c++20 -x c++ -M - | grep -o '/[^ ]*bits/stdc++.h')" \
  && g++ -std=c++20 -O2 -x c++-header "$header" -o "$header.gch"

WORKDIR /runner

COPY runners/common/runner-entrypoint.sh /runner/entrypoint.sh
COPY runners/cpp/runner.sh /runner/runner.sh

RUN chmod 0555 /runner/entrypoint.sh /runner/runner.sh

ENTRYPOINT ["/runner/runner.sh"]
