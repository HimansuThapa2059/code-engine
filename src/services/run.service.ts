import { runQueue } from "../queues/run.queue";
import { resultCache } from "../cache/resultCache";
import { hashCode } from "../utils/createHash";
import { JobStatus } from "../types/types";
import { ConflictError } from "../utils/errors";
import { config } from "../config";

type RunServiceProps = {
  language: string;
  code: string;
};

type RunServiceResult = {
  jobId: string;
  status: JobStatus;
  result?: string;
  error?: string;
  cached: boolean;
};

export const runService = async ({
  language,
  code,
}: RunServiceProps): Promise<RunServiceResult> => {
  const hash = hashCode(language, code);

  const cached = await resultCache.get(hash);
  if (cached) {
    return {
      jobId: hash,
      status: cached.status,
      cached: cached.status === "success" || cached.status === "error",
      ...(cached.result && { result: cached.result }),
      ...(cached.error && { error: cached.error }),
    };
  }

  const waiting = await runQueue.getWaitingCount();
  const active = await runQueue.getActiveCount();
  if (waiting + active >= config.maxQueueSize) {
    throw new ConflictError("Queue is full, please try again later");
  }

  await runQueue.add("run", { language, code, hash }, { jobId: hash });

  await resultCache.set(hash, { status: "queued" }, config.cacheTTLSeconds);

  return { jobId: hash, status: "queued", cached: false };
};
