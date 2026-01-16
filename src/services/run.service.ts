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

  // 1. Check cache
  const cached = await resultCache.get(hash);
  if (cached && cached.status !== "timeout") {
    return {
      jobId: hash,
      status: cached.status,
      cached: cached.status === "success" || cached.status === "error",
      ...(cached.result && { result: cached.result }),
      ...(cached.error && { error: cached.error }),
    };
  }

  // 2. Increment queue size counter
  // Store how many jobs are already in queue (running + queued)
  const current = await redis.incr(QUEUE_SIZE_KEY);
  if (current > config.maxQueueSize) {
    await redis.decr(QUEUE_SIZE_KEY);
    throw new ConflictError("Queue is full, please try again later");
  }

  // 3. Add job to BullMQ queue
  try {
    await runQueue.add(
      "run",
      { language, code, hash },
      { jobId: hash, removeDependencyOnFailure: true, removeOnFail: true }
    );
  } catch (err) {
    await redis.decr(QUEUE_SIZE_KEY);
    throw err;
  }

  const existing = await resultCache.get(hash);

  // 4. Set queued status in cache
  if (!existing) {
    await resultCache.set(hash, { status: "queued" }, config.cacheTTLSeconds);
  }

  return { jobId: hash, status: "queued", cached: false };
}
