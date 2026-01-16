import { Queue, QueueOptions } from "bullmq";
import { config } from "../config";

const options: QueueOptions = {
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
};

export const runQueue = new Queue("run", options);
