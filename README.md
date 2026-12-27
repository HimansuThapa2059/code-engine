<div align="center">

# Code Engine

A distributed code execution backend that runs untrusted code in isolated Kubernetes runner pods.

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-4f46e5.svg?style=flat-square" alt="License MIT"/></a>
  <a href="#"><img src="https://img.shields.io/badge/Infrastructure-Kubernetes-4f46e5.svg?style=flat-square&logo=kubernetes&logoColor=white" alt="Kubernetes"/></a>
  <a href="#"><img src="https://img.shields.io/badge/Queue-Redis-4f46e5.svg?style=flat-square&logo=redis&logoColor=white" alt="Redis"/></a>
</p>

</div>

Code Engine is a systems-focused backend project for learning how real execution platforms are built: request validation, hash-based deduplication, async job orchestration, isolated runtime pods, live log streaming, replayable buffered logs, and cached result retrieval.

The current implementation supports JavaScript, TypeScript, Python, Go, C++ and Java through dedicated custom runner images. The API and worker can run locally for a fast development loop, while actual code execution happens inside Kubernetes runner pods.

## System Overview

![Code Engine system overview](docs/system-overview.png)

## Key Capabilities

- **Isolated execution**: every run gets its own Kubernetes runner pod with restricted security settings and resource limits.
- **Hash-based deduplication**: identical `language + code` requests map to the same SHA-256 hash, which prevents unnecessary duplicate execution.
- **Asynchronous orchestration**: the API enqueues work through BullMQ so request handling stays decoupled from execution.
- **Live log streaming**: clients can open `GET /status/:jobId?stream=true` and receive NDJSON packets while the job is running.
- **Replayable logs**: buffered logs are stored in Redis so reconnecting clients can replay previous output before continuing live.
- **Runner hardening**: runner pods use the default seccomp profile, a process limit, and no Kubernetes credentials. Only the worker can manage pods.
- **No network access**: a network policy blocks all traffic from runner pods, so submitted code cannot reach the cluster or the internet. User code only starts after this block is active.
- **Separate timeout handling**: infinite loops and slow programs are classified as `timeout`, distinct from normal runtime `error`.

## Execution Flow

![Code Engine execution flow](docs/execution-flow.png)

## Supported Languages

Current custom runners:

- `javascript`
- `typescript` (types are removed, not checked)
- `python`
- `go`
- `cpp` (C++20)
- `java` (the class must be named `Main`)

Go, C++ and Java get up to 10 seconds to compile before the normal run time limit starts.

## Local Development

The fastest workflow right now is a hybrid setup:

1. Run Redis from the Kubernetes cluster and port-forward it locally.
2. Run the API locally in watch mode.
3. Run the worker locally in watch mode.
4. Let the worker create runner pods in Kubernetes for actual code execution.

Typical local loop:

```sh
kubectl scale deployment/code-engine-worker --replicas=0 -n code-engine
kubectl port-forward svc/redis 6379:6379 -n code-engine
npm run dev
npm run dev:worker
npm test
```

Redis needs a password. Run `task redis-password` and save the value as `REDIS_PASSWORD` in `.env`.

The first command stops the worker inside the cluster, so jobs go to your local worker. This gives a much faster feedback loop than rebuilding and redeploying the full app image for every change.

To use the web editor, start the frontend while the API is running and open `http://localhost:5173`:

```sh
cd frontend
npm install
npm run dev
```

## API

### `POST /run`

Request body:

```json
{
  "language": "javascript",
  "code": "console.log('Hello');"
}
```

Typical behavior:

- returns cached result immediately if the same request was already completed
- runs the code again if the last run failed because of an `INTERNAL_ERROR`
- returns queued/running status if the same request is already in progress
- otherwise enqueues a new execution job and returns a `jobId`
- `cached` is `true` when the result comes from an earlier run, and `false` for a new run

### `GET /status/:jobId`

Returns the current or final state of a job.

Example response:

```json
{
  "success": true,
  "data": {
    "jobId": "a1b2c3d4...",
    "status": "success",
    "result": "Hello\n",
    "error": null,
    "exitCode": 0
  }
}
```

When the submitted code fails, `error.code` is `RUNTIME_ERROR`, `TIMEOUT`, `OUT_OF_MEMORY` or `INTERNAL_ERROR`.

### `GET /status/:jobId?stream=true`

Streams NDJSON packets for live output and final status transitions.

Example packets:

```json
{"type":"stdout","text":"Hello\n","jobId":"a1b2c3d4..."}
{"type":"status","status":"success","error":null,"exitCode":0,"jobId":"a1b2c3d4..."}
```

### Errors

Failed requests always use the same format:

```json
{
  "success": false,
  "error": {
    "code": "QUEUE_FULL",
    "message": "The queue is full. Try again in 5 seconds."
  }
}
```

| Status | Code |
| ------ | ---- |
| 400 | `INVALID_REQUEST`, `INVALID_JSON` |
| 401 | `UNAUTHORIZED` |
| 404 | `JOB_NOT_FOUND`, `ROUTE_NOT_FOUND` |
| 413 | `REQUEST_TOO_LARGE` |
| 415 | `INVALID_REQUEST`, for an unsupported encoding |
| 500 | `INTERNAL_ERROR` |
| 503 | `QUEUE_FULL`, with a `Retry-After` header |

## Setup

### 1. Clone the repository

```sh
git clone https://github.com/HimansuThapa2059/code-engine
cd code-engine
```

### 2. Configure environment

```sh
cp .env.example .env
```

Set `ADMIN_PASSWORD` to open the queue dashboard at `/admin/queues`. It stays off when the password is empty.

### 3. Enter the dev environment

```sh
devbox shell
```

### 4. Create the local Kubernetes cluster

```sh
task cluster:create
```

### 5. Build and load the custom runner images

```sh
task runner:refresh
```

### 6. Deploy your changes to the cluster

```sh
task app:refresh
```

### 7. Port-forward the API if you want to use the in-cluster app

```sh
task app-port-forward
```

## Project Structure

```text
├── deploy/           # Helm chart and Kubernetes deployment templates
├── docs/             # Architecture and execution flow diagrams
├── frontend/         # Web editor built with React and Vite
├── k8s/              # Runner pod template
├── runners/          # Custom runner image for each language
├── src/
│   ├── cache/        # Redis result storage, buffered logs, and pub/sub
│   ├── controllers/  # HTTP request handlers
│   ├── lib/          # Kubernetes and language/runtime wiring
│   ├── middlewares/  # Express middleware
│   ├── queues/       # BullMQ queue configuration
│   ├── routes/       # API routes
│   ├── schemas/      # Request validation
│   ├── services/     # Core orchestration logic
│   ├── tests/        # Integration-style test coverage
│   ├── types/        # Shared API and execution types
│   ├── utils/        # Supporting utilities
│   └── workers/      # Queue worker and runner pod lifecycle
├── taskfile.yaml     # Local cluster and deployment commands
└── devbox.json       # Local toolchain configuration
```

## Roadmap

- Improve stream semantics and replay behavior further.
- Add stronger sandboxing and runtime hardening.
- Improve deployment and image refresh workflows for local Kubernetes development.
- Explore scaling strategies based on queue pressure and worker capacity.

## Why This Project

This project exists to learn the hard parts of backend execution systems in a hands-on way:

- isolated runtime design
- queue-driven orchestration
- Kubernetes-based execution
- stream delivery and log replay
- timeout vs runtime failure handling
- practical tradeoffs between local development speed and cluster realism

## Contributing

1. Fork and branch from the latest main line.
2. Keep changes scoped and explain the behavior being changed.
3. Add or update tests for execution, timeout, caching, or streaming behavior when relevant.
4. Run:

```sh
npm run typecheck
npm test
```

<div align="center">
Released under the <a href="LICENSE">MIT License</a>.
</div>
