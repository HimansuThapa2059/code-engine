import { runQueue } from "../queues/run.queue";
import { redis, resultCache } from "../cache/resultCache";
import { QueueFullError, TooManyRunningError } from "../utils/errors";
import { sleep } from "../utils/sleep";
import { hashCode } from "../utils/createHash";
import { config } from "../config";
import { JobResponse } from "../types/api";
import { CachedResult } from "../types/types";

const RETRY_AFTER_SECONDS = 5;

const queuedJob: CachedResult = {
  status: "queued",
  result: "",
  error: null,
  exitCode: null,
};

export type RunServiceProps = {
  language: string;
  code: string;
  client: string; // the network address, because there are no accounts
};

export type RunServiceResult = JobResponse & { cached: boolean };

async function findReusableResult(hash: string): Promise<CachedResult | null> {
  const cached = await resultCache.get(hash);

  // Our own failures are not the result of the code, so allow a new run
  if (
    cached?.error?.code === "INTERNAL_ERROR" &&
    !(await runQueue.getJob(hash))
  ) {
    return null;
  }

  return cached;
}

// It's "cached" only if it actually finished a previous run
const toResult = (hash: string, job: CachedResult): RunServiceResult => ({
  jobId: hash,
  ...job,
  cached: !["queued", "running"].includes(job.status),
});

export async function runService({
  language,
  code,
  client,
}: RunServiceProps): Promise<RunServiceResult> {
  const hash = hashCode(language, code);
  const lockKey = `lock:run:${hash}`;

  // Only one request at a time can queue the same code. The others wait for
  // its answer, because the queue may be full.
  while (true) {
    const existing = await findReusableResult(hash);
    if (existing) return toResult(hash, existing);

    if (await redis.set(lockKey, "locked", "EX", 10, "NX")) break;
    await sleep(50);
  }

  try {
    // Another request may have queued the same code before we got the lock
    const latest = await findReusableResult(hash);
    if (latest) return toResult(hash, latest);

    return await inOrder(() => queueJob(hash, { language, code, client }));
  } finally {
    await redis.del(lockKey);
  }
}

// Jobs are added one by one, so every check sees the real queue size
let lastJob: Promise<unknown> = Promise.resolve();

function inOrder<T>(addJob: () => Promise<T>): Promise<T> {
  const result = lastJob.then(addJob);
  lastJob = result.catch(() => {});
  return result;
}

async function queueJob(
  hash: string,
  { language, code, client }: RunServiceProps,
): Promise<RunServiceResult> {
  const jobs = await runQueue.getJobs(["waiting", "active"]);

  const own = jobs.filter((job) => job?.data.client === client);
  if (own.length >= config.maxRunsAtOnce) {
    throw new TooManyRunningError(config.maxRunsAtOnce);
  }
  if (jobs.length >= config.maxQueueSize) {
    throw new QueueFullError(RETRY_AFTER_SECONDS);
  }

  try {
    // Set status to queued so polling works before BullMQ picks it up
    await resultCache.del(hash);
    await resultCache.set(hash, queuedJob, config.cacheTTLSeconds);

    await runQueue.add(
      "run",
      { language, code, hash, client },
      {
        jobId: hash,
        removeOnComplete: true,
        removeOnFail: true,
        attempts: 1,
      },
    );

    return toResult(hash, queuedJob);
  } catch (err) {
    await resultCache.del(hash);
    throw err;
  }
}
