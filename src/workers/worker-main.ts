import { redis } from "../cache/resultCache";
import { deleteOldPods } from "../lib/k8s-runners";
import { logger } from "../logger";
import { executionWorker } from "./execution.worker";

logger.info("Worker process started. Waiting for jobs.");

const cleanUp = () =>
  deleteOldPods().catch((err) =>
    logger.warn("Pod cleanup failed", { error: err.message }),
  );

cleanUp();
setInterval(cleanUp, 60_000);

const shutdown = async (signal: string) => {
  logger.warn(`${signal} received: Initiating graceful worker shutdown`);

  await executionWorker.close();

  await redis.quit();

  logger.info("Worker gracefully stopped.");
  process.exit(0);
};

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
