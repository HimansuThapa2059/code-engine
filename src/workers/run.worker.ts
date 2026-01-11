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

    await resultCache.set(hash, { status: "running" }, config.cacheTTLSeconds);

    logger.info(`Job ${hash} started`);

    try {
      await new Promise((r) => setTimeout(r, config.codeExecTimeoutMs));

      const output = `Executed ${language} code of length ${code.length}`;

      await resultCache.set(
        hash,
        { status: "success", result: output },
        config.cacheTTLSeconds
      );

      logger.info(`Job ${hash} completed`);
    } catch (err: any) {
      await resultCache.set(
        hash,
        { status: "error", error: err.message },
        config.cacheTTLSeconds
      );

      logger.error(`Job ${hash} failed`, err);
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
