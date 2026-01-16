import { Worker } from "bullmq";
import { redis, resultCache } from "../cache/resultCache";
import { logger } from "../logger";
import { config } from "../config";
import {
  createRunnerPod,
  deletePod,
  getPodLogs,
  waitForPodCompletion,
} from "../lib/k8s-runners";

interface RunJobData {
  language: string;
  code: string;
  hash: string;
}

const QUEUE_SIZE_KEY = "run:queue:size";

export const executionWorker = new Worker<RunJobData>(
  "run",
  async (job) => {
    const { language, code, hash } = job.data;
    let podName: string | undefined;

    try {
      // 1. Set running in cache
      await resultCache.set(
        hash,
        { status: "running" },
        config.cacheTTLSeconds
      );
      logger.info(`Processing job ${hash}`);

      // 2. Encode code to base64
      const base64code = Buffer.from(code, "utf-8").toString("base64");

      // 3. Create pod
      podName = await createRunnerPod({ language, base64code, hash });
      if (!podName) throw new Error("Pod creation failed");

      // 4. Wait for pod completion
      const status = await waitForPodCompletion(
        podName,
        config.codeExecTimeoutMs
      );

      // 5. Fetch logs
      const output = await getPodLogs(podName);

      // 6. Success
      if (status === "Succeeded") {
        return await resultCache.set(
          hash,
          { status: "success", result: output },
          config.cacheTTLSeconds
        );
      }

      // 7. Failure
      await resultCache.set(
        hash,
        { status: "error", error: "Something went wrong!", result: output },
        config.cacheTTLSeconds
      );
    } catch (err: any) {
      logger.error(`Pod ${podName} failed: ${err.message}`);
      const isTimeout = err.message === "Execution Timeout";

      // 8. Get partial logs
      let partialLogs = "";
      if (podName) {
        try {
          partialLogs = await getPodLogs(podName);
        } catch {}
      }

      // 9. Timeout / Error
      await resultCache.set(
        hash,
        {
          status: isTimeout ? "timeout" : "error",
          error: isTimeout ? "Execution timed out" : "Something went wrong!",
          result: partialLogs,
        },
        config.cacheTTLSeconds
      );
    } finally {
      // 10. Delete pod
      if (podName) await deletePod(podName);

      // 11. Decrement queue size counter
      await redis.decr(QUEUE_SIZE_KEY);
    }
  },
  {
    connection: { host: config.redisHost, port: config.redisPort },
    concurrency: config.workerConcurrency,
    limiter: {
      max: 5, // max: 5 jobs at 1 sec
      duration: 1000,
    },
  }
);
