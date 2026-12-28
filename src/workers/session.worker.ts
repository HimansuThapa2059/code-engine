import { Job, Worker } from "bullmq";
import { config } from "../config";
import { deletePod } from "../lib/k8s-runners";
import {
  getStopReport,
  PodUnreachableError,
  startProgram,
  StopReport,
  Terminal,
} from "../lib/pod-terminal";
import { redisOptions } from "../lib/redis";
import { takePod } from "../lib/warm-pods";
import { logger } from "../logger";
import { ExitCode, ExitEvent } from "../sessions/messages";
import { QUEUE_NAME, SessionJob } from "../sessions/queue";
import { sessionStore } from "../sessions/store";

const MAX_OUTPUT_LENGTH = 1024 * 1024;
const OUTPUT_DELAY_MS = 15;
const CHECK_INTERVAL_MS = 1000;
const IDLE_WARNING_SECONDS = 30;

type StopCode = Extract<
  ExitCode,
  "IDLE" | "SESSION_LIMIT" | "OUTPUT_LIMIT" | "STOPPED" | "SESSION_LOST"
>;

const stopMessages: Record<StopCode, string> = {
  IDLE: "Stopped because nothing was typed for a while.",
  SESSION_LIMIT: "Stopped because it reached the longest time allowed.",
  OUTPUT_LIMIT: "Stopped because it printed too much.",
  STOPPED: "Stopped.",
  SESSION_LOST: "The server restarted. Run your program again.",
};

const stopped = (code: StopCode): ExitEvent => ({
  type: "exit",
  status: "stopped",
  code,
  message: stopMessages[code],
  exitCode: null,
});

const failed = (
  code: ExitCode,
  message: string,
  exitCode: number | null = null,
): ExitEvent => ({ type: "exit", status: "error", code, message, exitCode });

function describeExit(exitCode: number | null, report: StopReport): ExitEvent {
  switch (report) {
    case "TIMEOUT":
      return failed(
        "TIMEOUT",
        `Stopped after using ${config.cpuTimeSeconds} seconds of CPU time.`,
      );
    case "COMPILE_TIMEOUT":
      return failed("TIMEOUT", "Compiling took too long.");
    case "OUT_OF_MEMORY":
      return failed("OUT_OF_MEMORY", "Memory limit exceeded.", exitCode);
    default:
      return exitCode === 0
        ? { type: "exit", status: "success", code: null, message: null, exitCode }
        : failed(
            "RUNTIME_ERROR",
            `The program stopped with exit code ${exitCode}.`,
            exitCode,
          );
  }
}

// Joins output that arrives close together, and keeps it in order
function createOutput(id: string, onLimit: () => void) {
  let waiting = "";
  let total = 0;
  let timer: NodeJS.Timeout | undefined;
  let saved: Promise<void> = Promise.resolve();

  const flush = () => {
    clearTimeout(timer);
    timer = undefined;
    if (!waiting) return;

    const data = waiting;
    waiting = "";
    saved = saved.then(() => sessionStore.addEvent(id, { type: "output", data }));
    saved.catch(() => {}); // reported by finish()
  };

  return {
    add(text: string) {
      if (total >= MAX_OUTPUT_LENGTH) return;
      waiting += text.slice(0, MAX_OUTPUT_LENGTH - total);
      total += text.length;
      timer ??= setTimeout(flush, OUTPUT_DELAY_MS);
      if (total >= MAX_OUTPUT_LENGTH) onLimit();
    },
    finish() {
      flush();
      return saved;
    },
  };
}

const shutdown = new AbortController();

async function runSession(
  id: string,
  { limits }: SessionJob,
  start: (onOutput: (text: string) => void) => Promise<{
    podName: string;
    terminal: Terminal;
  }>,
): Promise<ExitEvent> {
  let stop: (code: StopCode) => void = () => {};
  const stopRequest = new Promise<StopCode>((resolve) => (stop = resolve));

  const output = createOutput(id, () => stop("OUTPUT_LIMIT"));
  const { podName, terminal } = await start(output.add);
  await sessionStore.addEvent(id, { type: "running" });

  const startedAt = Date.now();
  let lastInputAt = startedAt;
  let isWarned = false;

  const onShutdown = () => stop("SESSION_LOST");
  shutdown.signal.addEventListener("abort", onShutdown);
  if (shutdown.signal.aborted) onShutdown();

  let reading: Promise<void> = Promise.resolve();
  const readInput = () => {
    reading = reading
      .then(async () => {
        for (const input of await sessionStore.takeInput(id)) {
          if (input.type === "stop") return stop("STOPPED");
          if (input.type === "resize") {
            terminal.resize(input);
            continue;
          }

          terminal.write(input.data);
          lastInputAt = Date.now();
          if (isWarned) {
            isWarned = false;
            await sessionStore.addEvent(id, { type: "active" });
          }
        }
      })
      .catch((err) =>
        logger.warn("Reading input failed", { sessionId: id.slice(0, 8), error: err.message }),
      );
  };

  const check = async () => {
    if (!(await sessionStore.isAlive(id))) return stop("STOPPED");
    readInput(); // in case a signal was lost

    const now = Date.now();
    if (now - startedAt > limits.maxSessionSeconds * 1000) {
      return stop("SESSION_LIMIT");
    }

    const secondsLeft = Math.ceil(
      limits.idleTimeoutSeconds - (now - lastInputAt) / 1000,
    );
    if (secondsLeft <= 0) return stop("IDLE");

    const warnAt = Math.min(IDLE_WARNING_SECONDS, limits.idleTimeoutSeconds / 2);
    if (!isWarned && secondsLeft <= warnAt) {
      isWarned = true;
      await sessionStore.addEvent(id, { type: "idle", secondsLeft });
    }
  };

  const unsubscribe = await sessionStore.onInput(id, readInput);
  const checking = setInterval(
    () =>
      check().catch((err) =>
        logger.warn("Session check failed", { sessionId: id.slice(0, 8), error: err.message }),
      ),
    CHECK_INTERVAL_MS,
  );
  readInput();

  try {
    const result = await Promise.race([terminal.finished, stopRequest]);
    if (typeof result === "string") return stopped(result);

    return describeExit(
      result,
      result === 0 ? null : await getStopReport(podName, result),
    );
  } finally {
    clearInterval(checking);
    shutdown.signal.removeEventListener("abort", onShutdown);
    terminal.close();
    await unsubscribe();
    await reading;
    await output.finish();
  }
}

export const sessionWorker = new Worker<SessionJob>(
  QUEUE_NAME,
  async (job: Job<SessionJob>) => {
    const id = job.id ?? "";
    const { language, code, cols, rows } = job.data;
    // The full ID would let anyone who reads the logs join the session
    const context = { sessionId: id.slice(0, 8), language };

    if (!(await sessionStore.isAlive(id))) return;

    let podName: string | undefined;

    const start = async (onOutput: (text: string) => void) => {
      const attempt = async () => {
        podName = await takePod(language);
        const terminal = await startProgram(podName, code, { cols, rows }, onOutput);
        return { podName, terminal };
      };

      return attempt().catch((err) => {
        // A waiting pod can disappear, for example with its node
        if (!(err instanceof PodUnreachableError)) throw err;
        logger.warn("Pod unreachable, trying another one", { ...context, podName });
        if (podName) void deletePod(podName);
        return attempt();
      });
    };

    logger.info("Session started", context);
    let exit: ExitEvent;

    try {
      exit = await runSession(id, job.data, start);
    } catch (err: any) {
      logger.error("Session failed", { ...context, podName, error: err.message });
      exit = failed("INTERNAL_ERROR", "Something went wrong while running the code.");
    } finally {
      if (podName) void deletePod(podName);
    }

    await sessionStore.addEvent(id, exit);
    logger.info("Session ended", {
      ...context,
      podName,
      status: exit.status,
      code: exit.code,
      exitCode: exit.exitCode,
    });
  },
  {
    connection: redisOptions,
    autorun: false, // started once old pods are gone
    concurrency: config.maxSessions,
    lockDuration: 10_000,
    stalledInterval: 5000, // how often to look for sessions of crashed workers
    maxStalledCount: 0, // a conversation can't be continued by another worker
  },
);

sessionWorker.on("error", (err) =>
  logger.warn("Session worker error", { error: err.message }),
);

export async function closeSessionWorker() {
  shutdown.abort();
  await sessionWorker.close();
}
