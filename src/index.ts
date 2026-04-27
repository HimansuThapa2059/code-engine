import { app } from "./app";
import { config } from "./config";
import { logger } from "./logger";
import { setLogLevel } from "./logger/logger";
import { runQueue } from "./queues/run.queue";

setLogLevel(config.logLevel);

const server = app.listen(config.port, () => {
  logger.info(`Server listening on port ${config.port}`);
});

const shutdown = async (signal: string) => {
  logger.warn(`${signal} received, initiating graceful shutdown`);

  await runQueue.close();

  server.close(() => {
    logger.info("Cleanup complete. Exiting.");
    process.exit(0);
  });
};

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
