import { Queue } from "bullmq";
import { config } from "../config";

export const runQueue = new Queue("run", {
  connection: {
    host: config.redisHost,
    port: config.redisPort,
    db: config.redisDB,
    maxRetriesPerRequest: null,
    ...(config.redisPassword && { password: config.redisPassword }),
  },
  defaultJobOptions: {
    removeOnComplete: true,
    removeOnFail: false,
    attempts: config.maxWorkerRetries,
    backoff: { type: "exponential", delay: config.backoffDelayMs },
  },
});
