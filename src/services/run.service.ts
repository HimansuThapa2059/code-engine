import { runQueue } from "../queues/run.queue";
import { redis, resultCache } from "../cache/resultCache";
import { QueueFullError } from "../utils/errors";
import { hashCode } from "../utils/createHash";
import { config } from "../config";
import { JobResponse } from "../types/api";
import { CachedResult } from "../types/types";

const QUEUE_SIZE_KEY = "run:queue:size";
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
}: RunServiceProps): Promise<RunServiceResult> {
  const hash = hashCode(language, code);

  // 1. Check existing state
  const existing = await findReusableResult(hash);
  if (existing) return toResult(hash, existing);

  // 2. Concurrency Guard: Prevent multiple API nodes from queuing the same hash
  const lockKey = `lock:run:${hash}`;
  const acquired = await redis.set(lockKey, "locked", "EX", 10, "NX");

  if (!acquired) {
    return toResult(hash, queuedJob);
  }

  try {
    // Another request may have queued the same code before we got the lock
    const latest = await findReusableResult(hash);
    if (latest) return toResult(hash, latest);

    return await queueJob(hash, language, code);
  } finally {
    await redis.del(lockKey);
  }
}

async function queueJob(
  hash: string,
  language: string,
  code: string,
): Promise<RunServiceResult> {
  try {
    // 3. Global Capacity Check
    const currentQueueSize = await redis.incr(QUEUE_SIZE_KEY);
    if (currentQueueSize > config.maxQueueSize) {
      throw new QueueFullError(RETRY_AFTER_SECONDS);
    }

    // 4. Atomic Handover to Worker
    // Set status to queued so polling works before BullMQ picks it up
    await resultCache.del(hash);
    await resultCache.set(hash, queuedJob, config.cacheTTLSeconds);

    await runQueue.add(
      "run",
      { language, code, hash },
      {
        jobId: hash,
        removeOnComplete: true,
        removeOnFail: true,
        attempts: 1,
      },
    );

    return toResult(hash, queuedJob);
  } catch (err) {
    await redis.decr(QUEUE_SIZE_KEY);
    await resultCache.del(hash);
    throw err;
  }
}
