import { Worker } from "bullmq";
import { resultCache } from "../cache/resultCache";
import { logger } from "../logger";
import { config } from "../config";

interface RunJobData {
  language: string;
  code: string;
  hash: string;
}

export const runWorker = new Worker<RunJobData>(
  "run",
  async (job) => {
    const { language, code, hash } = job.data;
    const jobId = String(job.id);

    await resultCache.setByHash(
      hash,
      { jobId, status: "running" },
      config.cacheTTLSeconds
    );

    logger.info(`Job ${jobId} started`);

    try {
      await new Promise((r) => setTimeout(r, config.codeExecTimeoutMs));

      const output = `Executed ${language} code of length ${code.length}`;

      await resultCache.setByHash(
        hash,
        { jobId, status: "success", result: output },
        config.cacheTTLSeconds
      );

      logger.info(`Job ${jobId} completed`);
    } catch (err: any) {
      await resultCache.setByHash(
        hash,
        { jobId, status: "error", error: err.message },
        config.cacheTTLSeconds
      );

      logger.error(`Job ${jobId} failed`, err);
    }
  },
  {
    connection: {
      host: config.redisHost,
      port: config.redisPort,
      db: config.redisDB,
      ...(config.redisPassword && { password: config.redisPassword }),
    },
    concurrency: config.workerConcurrency,
  }
);
