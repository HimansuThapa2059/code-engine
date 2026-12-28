import { config } from "./config";
import { logger } from "./logger";
import { setLogLevel } from "./logger/logger";
import { createServer } from "./server";

setLogLevel(config.logLevel);

const { server, close } = createServer();

server.listen(config.port, () => {
  logger.info(`Server listening on port ${config.port}`);
});

const shutdown = async (signal: string) => {
  logger.warn(`${signal} received, initiating graceful shutdown`);
  setTimeout(() => process.exit(1), 10_000).unref();

  await close();
  logger.info("Cleanup complete. Exiting.");
  process.exit(0);
};

process.once("SIGTERM", () => shutdown("SIGTERM"));
process.once("SIGINT", () => shutdown("SIGINT"));
