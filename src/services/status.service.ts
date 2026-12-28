import { resultCache } from "../cache/resultCache";
import { config } from "../config";
import { runQueue } from "../queues/run.queue";
import { StreamPacket } from "../types/api";
import { CachedResult, JobError, JobStatus } from "../types/types";

const CHECK_INTERVAL_MS = 2000;
const MAX_MISSING_MS = 60_000;

const stoppedError: JobError = {
  code: "INTERNAL_ERROR",
  message: "The job stopped before it could finish",
};

const isFinished = (status: JobStatus) =>
  !["queued", "running"].includes(status);

export async function getJobResult(
  jobId: string,
): Promise<CachedResult | null> {
  const saved = await resultCache.get(jobId);
  if (saved?.status !== "running") return saved;

  const job = await runQueue.getJob(jobId);
  const state = await job?.getState();
  if (job && state !== "failed" && state !== "completed") return saved;

  // The job may have finished after the first read
  const latest = (await resultCache.get(jobId)) ?? saved;
  if (latest.status !== "running") return latest;

  const stopped = { ...latest, status: "error" as const, error: stoppedError };
  await resultCache.set(jobId, stopped, config.cacheTTLSeconds);
  return stopped;
}

// Messages only say that something new was saved. The output is always read
// from Redis, starting where this client stopped, so a lost message is fine.
export async function streamJob(
  jobId: string,
  send: (packet: StreamPacket) => void,
  signal: AbortSignal,
): Promise<void> {
  let position = 0;
  let status: JobStatus | undefined;
  let lastSeen = Date.now();
  let hasNews = true;
  let wakeUp = () => {};

  const notify = () => {
    hasNews = true;
    wakeUp();
  };

  const sendStatus = ({ status, error, exitCode }: Omit<CachedResult, "result">) =>
    send({ type: "status", status, jobId, error, exitCode });

  const unsubscribe = await resultCache.subscribe(jobId, notify);
  signal.addEventListener("abort", notify);

  try {
    while (!signal.aborted) {
      if (!hasNews) await getJobResult(jobId); // notices jobs that stopped
      hasNews = false;

      const update = await resultCache.getUpdate(jobId, position);

      if (update) {
        lastSeen = Date.now();
        position = update.position;

        if (!isFinished(update.status) && update.status !== status) {
          sendStatus(update);
        }
        status = update.status;

        for (const text of update.text.match(/[^\n]*\n|[^\n]+/g) ?? []) {
          send({ type: "stdout", text, jobId });
        }

        if (isFinished(update.status)) return sendStatus(update);
      } else if (Date.now() - lastSeen > MAX_MISSING_MS) {
        return sendStatus({ status: "error", error: stoppedError, exitCode: null });
      }

      if (!hasNews) {
        await new Promise<void>((resolve) => {
          const timer = setTimeout(resolve, CHECK_INTERVAL_MS);
          wakeUp = () => {
            clearTimeout(timer);
            resolve();
          };
        });
      }
    }
  } finally {
    await unsubscribe();
  }
}
