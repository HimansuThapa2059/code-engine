import { app } from "./app";
import { config } from "./config";
import { logger } from "./logger";
import { setLogLevel } from "./logger/logger";
import { runQueue } from "./queues/run.queue";
import { executionWorker } from "./workers/execution.worker";

setLogLevel(config.logLevel);

const server = app.listen(config.port, () => {
  logger.info(`🚀 Server listening on port ${config.port}`);
});

const shutdown = async (signal: string) => {
  logger.warn(`${signal} received, shutting down...`);

  await executionWorker.close();
  await runQueue.close();
  server.close(() => process.exit(0));
};

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
