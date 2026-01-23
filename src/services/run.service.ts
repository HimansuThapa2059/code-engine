import { runQueue } from "../queues/run.queue";
import { redis, resultCache } from "../cache/resultCache";
import { ConflictError } from "../utils/errors";
import { hashCode } from "../utils/createHash";
import { config } from "../config";
import { JobStatus } from "../types/types";

const QUEUE_SIZE_KEY = "run:queue:size";

export type RunServiceProps = {
  language: string;
  code: string;
};

export type RunServiceResult = {
  jobId: string;
  status: JobStatus;
  result?: string;
  error?: string;
  cached: boolean;
};

export async function runService({
  language,
  code,
}: RunServiceProps): Promise<RunServiceResult> {
  const hash = hashCode(language, code);

  // 1. Check existing state
  const cached = await resultCache.get(hash);

  if (cached) {
    // If the job is anywhere in the lifecycle, don't re-queue it
    const activeStates: JobStatus[] = [
      "success",
      "error",
      "queued",
      "running",
      "timeout",
    ];

    if (activeStates.includes(cached.status)) {
      return {
        jobId: hash,
        status: cached.status,
        // It's "cached" only if it actually finished a previous run
        cached: !["queued", "running"].includes(cached.status),
        ...(cached.result && { result: cached.result }),
        ...(cached.error && { error: cached.error }),
      };
    }
  }

  // 2. Concurrency Guard: Prevent multiple API nodes from queuing the same hash
  const lockKey = `lock:run:${hash}`;
  const acquired = await redis.set(lockKey, "locked", "EX", 10, "NX");

  if (!acquired) {
    return { jobId: hash, status: "queued", cached: false };
  }

  try {
    // 3. Global Capacity Check
    const currentQueueSize = await redis.incr(QUEUE_SIZE_KEY);
    if (currentQueueSize > config.maxQueueSize) {
      await redis.decr(QUEUE_SIZE_KEY);
      throw new ConflictError("Server capacity reached.");
    }

    // 4. Atomic Handover to Worker
    // Set status to queued so polling works before BullMQ picks it up
    await resultCache.set(hash, { status: "queued" }, config.cacheTTLSeconds);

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

    return { jobId: hash, status: "queued", cached: false };
  } catch (err) {
    await redis.decr(QUEUE_SIZE_KEY);
    await resultCache.del(hash);
    throw err;
  } finally {
    await redis.del(lockKey);
  }
}
