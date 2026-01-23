import { redis } from "../cache/resultCache";
import { logger } from "../logger";
import { executionWorker } from "./execution.worker";

logger.info("⚙️ Worker process started. Waiting for jobs...");

const shutdown = async (signal: string) => {
  logger.warn(`${signal} received: Initiating graceful worker shutdown`);

  await executionWorker.close();

  await redis.quit();

  logger.info("Worker gracefully stopped.");
  process.exit(0);
};

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
