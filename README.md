<div align="center">

# Code Engine Interactive

**Run untrusted code in a live terminal, inside isolated Kubernetes pods.**

[![CI](https://github.com/HimansuThapa2059/code-engine/actions/workflows/ci.yml/badge.svg?branch=interactive)](https://github.com/HimansuThapa2059/code-engine/actions/workflows/ci.yml?query=branch%3Ainteractive)

</div>

Write code in one of six languages and run it in its own locked-down pod. The program keeps running while you type, so it can ask questions, wait for answers and show menus, like in a terminal on your own computer.

This is one of two versions of Code Engine:

| Branch                                                              | Best for                                                        |
| ------------------------------------------------------------------- | --------------------------------------------------------------- |
| `interactive` (this one)                                            | Programs that need input. Every run is live, nothing is cached. |
| [`main`](https://github.com/HimansuThapa2059/code-engine/tree/main) | Programs without input. A simple HTTP API with saved results.   |

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/web-editor-dark.png">
  <img src="docs/web-editor-light.png" alt="Web editor running a C++ program that asks for numbers">
</picture>

## Features

- **Live input**: a real terminal, with colors, arrow keys, Ctrl+C and Ctrl+D
- **Isolated programs**: every program gets a new pod with no network, no root access and strict limits
- **Fast start**: pods wait for code, so a small program can start in a fraction of a second
- **Waiting line**: when all places are taken, people wait in order and see their number
- **Nothing left behind**: programs stop when nobody types, when the page is closed, or when they run too long
- **Survives a refresh**: reload the page and the program is still there, with all its output
- **Fair use**: each IP address can have 2 programs open

## How it works

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/system-overview-dark.svg">
  <img src="docs/system-overview-light.svg" alt="Code Engine system overview">
</picture>

The API holds the connections and the worker holds the programs. They never talk to each other directly, everything goes through Redis.

<details>
<summary><b>See every step of a session</b></summary>

```mermaid
sequenceDiagram
    autonumber
    actor Client
    participant API
    participant Redis as Redis + BullMQ
    participant Worker
    participant Pod as Runner pod

    Client->>API: Open a WebSocket, send start (language, code)
    API->>API: Check the origin, the message and the limits

    alt No places and the line is full
        API-->>Client: error SERVER_BUSY
    else
        API->>Redis: Add the session to the line
        API-->>Client: created (sessionId)

        loop While all places are taken
            API-->>Client: waiting (position)
        end

        Redis->>Worker: Next session
        Worker->>Pod: Send the code to a waiting pod
        Worker-->>Client: running

        loop Until the program ends
            Pod-->>Worker: Output
            Worker->>Redis: Save it and send a signal
            API-->>Client: output
            Client->>API: input
            API->>Redis: Save it and send a signal
            Worker->>Pod: Type it into the terminal
        end

        Worker-->>Client: exit (why it ended)
        Worker->>Pod: Delete the pod
    end
```

</details>

## Quick start

You need [Docker](https://docs.docker.com/get-docker/) and [Devbox](https://www.jetify.com/devbox). Devbox installs the other tools, such as Node.js, kind, kubectl, Helm and Task.

**1. Get the code**

```sh
git clone --branch interactive https://github.com/HimansuThapa2059/code-engine
cd code-engine
devbox shell
```

**2. Start the app**

```sh
task cluster:create     # create the cluster and deploy the app
task runner:refresh     # build the image for each language (slow the first time)
task app-port-forward   # open the API on http://localhost:3000, keep this running
```

**3. Start the web editor** in a second terminal

```sh
cd code-engine
devbox shell
cd frontend
npm install
npm run dev
```

**4. Try it**

Open http://localhost:5173, choose **C++** and the sample **Add numbers**, then click **Run**. Type a number in the terminal and press Enter.

To remove everything, run `task cluster:destroy`.

### Switching from `main`

Both versions use the same cluster, but need different images. After changing the branch, stop everything that is running and update them:

```sh
git checkout interactive   # or main, to go back
task runner:refresh
task app:refresh
task app-port-forward
```

Then run `npm install` and `npm run dev` in `frontend` again.

### If something doesn't work

| Problem                                  | What to do                                                                              |
| ---------------------------------------- | --------------------------------------------------------------------------------------- |
| "Can't reach the server"                 | Check that `task app-port-forward` is still running. It stops when the app restarts.    |
| Port 3000 is already in use              | Stop `npm run dev` in the main folder. It uses the same port as the app in the cluster. |
| You stay in line, but nobody is using it | Run `task status`. Two `code-engine-worker` pods should be running.                     |
| The first programs start slowly          | Wait a minute after starting, until the pods are ready.                                 |

## Languages

| Language   | `language`   | Version    | CPU | Memory |
| ---------- | ------------ | ---------- | --- | ------ |
| JavaScript | `javascript` | Node.js 24 | 0.5 | 256 MB |
| TypeScript | `typescript` | Node.js 24 | 0.5 | 256 MB |
| Python     | `python`     | 3.11       | 0.4 | 128 MB |
| Go         | `go`         | 1.27       | 1   | 512 MB |
| C++        | `cpp`        | C++20      | 1   | 512 MB |
| Java       | `java`       | 25         | 1   | 512 MB |

- Programs can use 10 seconds of CPU time. Waiting for input doesn't count.
- Go, C++ and Java get up to 10 seconds to compile.
- TypeScript types are removed, not checked.
- The main Java class must be named `Main`.

## Limits

To change them in the cluster, edit `deploy/values.yaml` and run `task app:refresh`. When you run the API and the worker on your own machine, use these names in `.env`:

| Setting                   | Default | Meaning                                             |
| ------------------------- | ------- | --------------------------------------------------- |
| `MAX_SESSIONS`            | 5       | Programs running at the same time                   |
| `MAX_WAITING`             | 20      | People who can wait in line                         |
| `MAX_SESSIONS_PER_PERSON` | 2       | Programs for each IP address, running or waiting    |
| `MAX_STARTS_PER_MINUTE`   | 20      | Starts for each IP address                          |
| `IDLE_TIMEOUT_SECONDS`    | 120     | Stops a program when nothing is typed               |
| `MAX_SESSION_SECONDS`     | 600     | Stops a program even if someone is typing           |
| `CPU_TIME_SECONDS`        | 10      | Work a program can do                               |
| `RECONNECT_SECONDS`       | 15      | How long a program is kept after the page is closed |

A program can also print at most 1 MB.

## API

Everything about a program happens over one WebSocket at `/sessions`. Each message is a JSON object.

**The client sends**

| Message                                                                          | When                                       |
| -------------------------------------------------------------------------------- | ------------------------------------------ |
| `{"type": "start", "language": "python", "code": "...", "cols": 80, "rows": 24}` | First, to run a program                    |
| `{"type": "resume", "sessionId": "...", "from": 0}`                              | First, to continue after a lost connection |
| `{"type": "input", "data": "Asha\r"}`                                            | The user types, `\r` is the Enter key      |
| `{"type": "resize", "cols": 100, "rows": 30}`                                    | The terminal changes size                  |
| `{"type": "stop"}`                                                               | To stop the program or leave the line      |

**The server sends**

| Message                                                      | Meaning                                                 |
| ------------------------------------------------------------ | ------------------------------------------------------- |
| `{"type": "created", "sessionId": "..."}`                    | The session exists. Keep the ID secret, it gives access |
| `{"type": "waiting", "position": 3}`                         | The place in line                                       |
| `{"type": "running"}`                                        | The program has started                                 |
| `{"type": "output", "data": "Name: "}`                       | New output                                              |
| `{"type": "idle", "secondsLeft": 30}`                        | The program stops soon, unless something is typed       |
| `{"type": "active"}`                                         | Something was typed, so it won't stop                   |
| `{"type": "exit", "status": "success", "exitCode": 0, ...}`  | The program ended                                       |
| `{"type": "error", "code": "SERVER_BUSY", "message": "..."}` | The session could not start                             |

Messages from `running` to `exit` also have a `seq` number. To continue after a lost connection, send the last one as `from`.

- **`exit` codes:** `RUNTIME_ERROR`, `TIMEOUT`, `OUT_OF_MEMORY`, `OUTPUT_LIMIT`, `IDLE`, `SESSION_LIMIT`, `STOPPED`, `SESSION_LOST`, `INTERNAL_ERROR`
- **`error` codes:** `SERVER_BUSY`, `TOO_MANY_SESSIONS`, `TOO_MANY_REQUESTS`, `SESSION_NOT_FOUND`, `INVALID_MESSAGE`, `INTERNAL_ERROR`

To see how busy the server is:

```sh
curl http://localhost:3000/capacity
```

```json
{
  "success": true,
  "data": {
    "running": 5,
    "maxRunning": 5,
    "waiting": 2,
    "maxWaiting": 20,
    "idleTimeoutSeconds": 120
  }
}
```

## Design decisions

**Why WebSockets?** Typing and output go both ways at the same time, and a WebSocket is one connection for both.

**Why a real terminal in the pod?** Many programs only show a question right away when they are connected to a terminal. It also makes colors and Ctrl+C work.

**Why no cache?** The output depends on what the user types, so an old result would be wrong.

**Why count CPU time and not normal time?** A program that waits for an answer does no work, and shouldn't be stopped for it. An endless loop is still stopped after 10 seconds.

**What if someone closes the page?** The API renews a key in Redis while the page is open. When it runs out after 15 seconds, the program stops or the place in line is given up. This also works if the API itself crashes.

**What if a message is lost?** Redis pub/sub only signals that something new was saved. Input and output are always read from Redis, so nothing is skipped or shown twice.

**What if a worker crashes?** The program was in the middle of a conversation, so it can't be started again by another worker. The user is told that it was lost.

**How do programs start fast?** Starting a pod takes about 5 seconds, so each worker keeps one pod per language ready. `WARM_PODS_PER_LANGUAGE` changes how many are kept.

## Security

Running code from strangers is the main risk, so each runner pod is limited in several ways:

| Risk                                 | Protection                                                                               |
| ------------------------------------ | ---------------------------------------------------------------------------------------- |
| Reaching the internet or the cluster | A network policy blocks all traffic, and user code only starts after the block is active |
| Taking over the container            | No root, no extra Linux capabilities, read-only file system                              |
| Attacking the system kernel          | The default seccomp profile filters system calls                                         |
| Using the Kubernetes API             | No credentials in the pod, and only the worker can manage pods                           |
| Using all the resources              | Limits on CPU, memory, disk, processes, output and time                                  |
| Taking all the places                | Each IP address can have a few programs open, and idle programs are stopped              |
| Using it from another website        | Only allowed origins can connect                                                         |
| Joining someone else's program       | Session IDs are random and can't be guessed                                              |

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

Stop `task app-port-forward`, because it uses the same port. Then run each of these in its own terminal:

```sh
task redis-port-forward
npm run dev
npm run dev:worker
```

- **Tests:** `npm test` starts its own API and uses the running worker and cluster, so nobody else should use them at that moment.
- **Behind a proxy:** set `TRUST_PROXY=true`, otherwise everyone shares the same limits. Keep it off without a proxy, because clients could fake their address.
- **Another address for the web editor:** add it to `ALLOWED_ORIGINS`.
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

Node.js, TypeScript, Express, WebSockets, BullMQ, Redis, Kubernetes, Helm, Docker, React, xterm.js and Tailwind CSS.

## Contributing

Issues and pull requests are welcome. Please keep each change small, add a test when the behavior changes, and run `npm run typecheck` and `npm test` first.

## License

[MIT](LICENSE)
