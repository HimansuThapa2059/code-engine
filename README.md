<div align="center">

# Code Engine

**Run untrusted code in isolated Kubernetes pods, with live output.**

[![CI](https://github.com/HimansuThapa2059/code-engine/actions/workflows/ci.yml/badge.svg)](https://github.com/HimansuThapa2059/code-engine/actions/workflows/ci.yml)

</div>

Send code in one of six languages. Code Engine puts it in a queue, runs it in its own locked-down pod, streams the output while it runs, and saves the result.

I built it to learn how code execution platforms work behind the scenes: job queues, isolation, live streaming and failure handling.

There are two versions of Code Engine:

| Branch                                                                            | Best for                                                            |
| --------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| `main` (this one)                                                                 | Programs without input. A simple HTTP API with saved results.       |
| [`interactive`](https://github.com/HimansuThapa2059/code-engine/tree/interactive) | Programs that ask for input. You type in a live terminal, no cache. |

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/web-editor-dark.png">
  <img src="docs/web-editor-light.png" alt="Web editor running a Java program">
</picture>

## Features

- **Isolated runs**: every run gets a new pod with no network, no root access and strict limits
- **Fast start**: pods wait for code, so a small program can finish in under half a second
- **Live output**: output is streamed line by line, and can be replayed if you connect late
- **No repeated work**: the same code is not run twice while its result is saved
- **Clear results**: success, error, timeout and out of memory are reported separately
- **Overload protection**: when the queue is full, the API says so and tells the client when to retry
- **Fair use**: each IP address can run 10 programs per minute, and 2 at the same time
- **Web editor**: a small React app to write and run code in the browser

## How it works

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/system-overview-dark.svg">
  <img src="docs/system-overview-light.svg" alt="Code Engine system overview">
</picture>

The API and the worker never talk to each other directly. Everything goes through Redis, so each one can be restarted or scaled on its own.

<details>
<summary><b>See every step of a request</b></summary>

```mermaid
sequenceDiagram
    autonumber
    actor Client
    participant API
    participant Redis as Redis + BullMQ
    participant Worker
    participant Pod as Runner pod

    Client->>API: POST /run (language, code)
    API->>API: Validate and create SHA-256 hash
    API->>Redis: Look for this hash

    alt Already finished
        Redis-->>API: Saved result
        API-->>Client: 200 with the result (cached: true)
    else Already queued or running
        Redis-->>API: Current status
        API-->>Client: 202 with the same jobId
    else Queue is full
        API-->>Client: 503 QUEUE_FULL with Retry-After
    else New code
        API->>Redis: Save as queued and add the job
        API-->>Client: 202 with jobId
        Client->>API: GET /status/:jobId?stream=true
        API->>Redis: Subscribe, then read the saved output
        Redis->>Worker: Next job
        Worker->>Pod: Send the code to a waiting pod

        loop While the code runs
            Pod-->>Worker: Output
            Worker->>Redis: Save output and send a signal
            Redis-->>API: New output
            API-->>Client: NDJSON packet
        end

        Pod-->>Worker: Exit code
        Worker->>Redis: Save the result and send a signal
        Note over Worker,Redis: success, error or timeout
        Redis-->>API: Final status
        API-->>Client: Final packet, stream closes
        Worker->>Pod: Delete the pod
    end
```

</details>

## Quick start

You need [Docker](https://docs.docker.com/get-docker/) and [Devbox](https://www.jetify.com/devbox). Devbox installs the other tools, such as Node.js, kind, kubectl, Helm and Task.

```sh
git clone https://github.com/HimansuThapa2059/code-engine
cd code-engine
devbox shell

task cluster:create     # create the cluster and deploy the app
task runner:refresh     # build the image for each language (slow the first time)
task app-port-forward   # open the API on http://localhost:3000
```

In a second terminal, start the web editor and open http://localhost:5173:

```sh
cd code-engine
devbox shell
cd frontend
npm install
npm run dev
```

To remove everything, run `task cluster:destroy`.

## Languages

| Language   | `language`   | Version    | CPU | Memory |
| ---------- | ------------ | ---------- | --- | ------ |
| JavaScript | `javascript` | Node.js 24 | 0.5 | 256 MB |
| TypeScript | `typescript` | Node.js 24 | 0.5 | 256 MB |
| Python     | `python`     | 3.11       | 0.4 | 128 MB |
| Go         | `go`         | 1.27       | 1   | 512 MB |
| C++        | `cpp`        | C++20      | 1   | 512 MB |
| Java       | `java`       | 25         | 1   | 512 MB |

- Programs can run for 10 seconds. Go, C++ and Java get up to 10 more seconds to compile.
- TypeScript types are removed, not checked.
- The main Java class must be named `Main`.

## API

### Run code

```sh
curl -X POST http://localhost:3000/run \
  -H "Content-Type: application/json" \
  -d '{"language": "python", "code": "print(\"Hello\")"}'
```

```json
{
  "success": true,
  "data": {
    "jobId": "a1b2c3d4...",
    "status": "queued",
    "result": "",
    "error": null,
    "exitCode": null,
    "cached": false
  }
}
```

`cached` is `true` when the result comes from an earlier run.

### Get the result

```sh
curl http://localhost:3000/status/<jobId>
```

`status` is `queued`, `running`, `success`, `error` or `timeout`. If the code fails, `error.code` is `RUNTIME_ERROR`, `TIMEOUT`, `OUT_OF_MEMORY` or `INTERNAL_ERROR`.

### Stream the output

```sh
curl -N "http://localhost:3000/status/<jobId>?stream=true"
```

Each line is one JSON object:

```json
{"type":"stdout","text":"Hello\n","jobId":"a1b2c3d4..."}
{"type":"status","status":"success","jobId":"a1b2c3d4...","error":null,"exitCode":0}
```

If the run has already finished, the status comes first, followed by the saved output.

### Errors

Failed requests always have the same format:

```json
{
  "success": false,
  "error": {
    "code": "QUEUE_FULL",
    "message": "The queue is full. Try again in 5 seconds."
  }
}
```

| Status | Code                                             |
| ------ | ------------------------------------------------ |
| 400    | `INVALID_REQUEST`, `INVALID_JSON`                |
| 401    | `UNAUTHORIZED`                                   |
| 404    | `JOB_NOT_FOUND`, `ROUTE_NOT_FOUND`               |
| 413    | `REQUEST_TOO_LARGE`                              |
| 415    | `INVALID_REQUEST`, for an unsupported encoding   |
| 429    | `TOO_MANY_REQUESTS`, with a `Retry-After` header |
| 429    | `TOO_MANY_RUNNING`                               |
| 500    | `INTERNAL_ERROR`                                 |
| 503    | `QUEUE_FULL`, with a `Retry-After` header        |

## Design decisions

**Why a queue?** Running code takes seconds, and many requests can arrive at once. The API only adds a job and answers right away, and workers take jobs at their own speed.

**Why one pod per run?** Nothing is shared between two runs, so one program can't read or break another. Starting a pod takes about 5 seconds, so pods are started before they are needed.

**How do runs start fast?** Each worker keeps one pod per language ready, with its network already blocked. A run takes a waiting pod, and the worker starts the next one in the background. If no pod is ready, the run waits for a new one. The cost is memory, because the pods wait even when nobody runs code. `WARM_PODS_PER_LANGUAGE` changes how many are kept.

**Why use a hash as the job ID?** The ID is the SHA-256 hash of the language and the code. The same code always gets the same ID, which makes it easy to find a saved result or a run that is already in progress.

**Why save output and publish it?** Redis pub/sub is fast, but it forgets messages. The worker also saves the output, so a client that connects late can still see what was printed before.

**What if a live message is lost?** Redis pub/sub only signals that something new was saved. The output is always read from Redis, starting where the client stopped, so nothing is skipped or sent twice. The API also checks every 2 seconds in case a signal never arrives.

**What if a worker crashes?** BullMQ notices that the job is no longer being worked on and gives it to another worker. The new worker clears the old output, then runs the code again in a new pod. After a second crash, the job fails with `INTERNAL_ERROR`.

## Speed

Time from sending a small program to getting its result, measured on a local kind cluster:

| Language   | New pod for every run | Waiting pod |
| ---------- | --------------------- | ----------- |
| Python     | about 6 s             | 0.1 s       |
| JavaScript | about 6 s             | 0.1 s       |
| TypeScript | about 6 s             | 0.3 s       |
| Go         | about 6 s             | 0.4 s       |
| C++        | about 6 s             | 0.5 s       |
| Java       | about 6 s             | 0.7 s       |

Go, C++ and Java include the time to compile. If no pod is waiting, a run takes about 5 seconds.

## Security

Running code from strangers is the main risk, so each runner pod is limited in several ways:

| Risk                                 | Protection                                                                               |
| ------------------------------------ | ---------------------------------------------------------------------------------------- |
| Reaching the internet or the cluster | A network policy blocks all traffic, and user code only starts after the block is active |
| Taking over the container            | No root, no extra Linux capabilities, read-only file system                              |
| Attacking the system kernel          | The default seccomp profile filters system calls                                         |
| Using the Kubernetes API             | No credentials in the pod, and only the worker can manage pods                           |
| Using all the resources              | Limits on CPU, memory, disk, processes and time                                          |
| Filling the queue                    | Each IP address can only run a few programs per minute, and at the same time             |

**Known limits**

- Pods share the kernel of their node, so a serious kernel bug could still break the isolation. gVisor or Kata Containers would add another layer.
- There are no user accounts, so the limits count IP addresses. People on the same network share them.

This is a learning project. Don't open it to the public internet as it is.

## Development

For faster changes, run the API and the worker on your machine and keep Redis and the runner pods in the cluster.

```sh
npm install
cp .env.example .env
task redis-password     # save this in .env as REDIS_PASSWORD
kubectl scale deployment/code-engine-worker --replicas=0 -n code-engine
```

Then run each of these in its own terminal:

```sh
task redis-port-forward
npm run dev
npm run dev:worker
```

- **Tests:** `npm test` runs the tests against the running API, worker and cluster. It clears the Redis database.
- **Behind a proxy:** set `TRUST_PROXY=true`, otherwise everyone shares the same limits. Keep it off without a proxy, because clients could fake their address.
- **Queue dashboard:** set `ADMIN_PASSWORD` in `.env`, then open `/admin/queues`.
- **Deploy your changes to the cluster:** run `task app:refresh`.

```text
├── deploy/      # Helm chart
├── frontend/    # Web editor
├── k8s/         # Runner pod template
├── runners/     # Image for each language
└── src/         # API and worker
```

## Built with

Node.js, TypeScript, Express, BullMQ, Redis, Kubernetes, Helm, Docker, React and Tailwind CSS.

## Contributing

Issues and pull requests are welcome. Please keep each change small, add a test when the behavior changes, and run `npm run typecheck` and `npm test` first.

## License

[MIT](LICENSE)
