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

  const cached = await resultCache.getByHash(hash);
  if (cached && (cached.status === "success" || cached.status === "error")) {
    return {
      cached: true,
      jobId: cached.jobId,
      status: cached.status,
      ...(cached.result && { result: cached.result }),
      ...(cached.error && { error: cached.error }),
    };
  }

  const waiting = await runQueue.getWaitingCount();
  const active = await runQueue.getActiveCount();
  if (waiting + active >= config.maxQueueSize) {
    throw new ConflictError("Queue is full, please try again later");
  }

  const job = await runQueue.add(
    "run",
    { language, code, hash },
    { jobId: `job-${language}-${Date.now()}` }
  );

  await resultCache.setByHash(
    hash,
    { jobId: String(job.id), status: "queued" },
    config.cacheTTLSeconds
  );

  await resultCache.setJobMapping(String(job.id), hash, config.cacheTTLSeconds);

  return { jobId: String(job.id), status: "queued", cached: false };
};
