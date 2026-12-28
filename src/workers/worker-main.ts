import { config } from "../config";
import { deleteOldPods, deletePodsOfThisWorker } from "../lib/k8s-runners";
import { closeRedis } from "../lib/redis";
import { closeWarmPods, refreshWarmPods } from "../lib/warm-pods";
import { logger } from "../logger";
import { setLogLevel } from "../logger/logger";
import { applySessionLimit, removeAbandoned, sessionQueue } from "../sessions/queue";
import { closeSessionWorker, sessionWorker } from "./session.worker";

const REFRESH_INTERVAL_MS = 60_000;
const LINE_CHECK_INTERVAL_MS = 3000;

setLogLevel(config.logLevel);

const attempt = (name: string, task: Promise<unknown>) =>
  task.catch((err) => logger.warn(`${name} failed`, { error: err.message }));

function refresh() {
  void attempt("Pod cleanup", deleteOldPods());
  void attempt("Session limit", applySessionLimit());
  refreshWarmPods();
}

async function start() {
  // Pods from before a crash must be gone before new ones are created
  await attempt("Pod cleanup", deletePodsOfThisWorker());
  await applySessionLimit();
  refresh();

  setInterval(refresh, REFRESH_INTERVAL_MS);
  setInterval(
    () => void attempt("Line cleanup", removeAbandoned()),
    LINE_CHECK_INTERVAL_MS,
  );

  void sessionWorker.run();
  logger.info("Worker started. Waiting for sessions.");
}

const ready = start();

const shutdown = async (signal: string) => {
  logger.warn(`${signal} received: Initiating graceful worker shutdown`);

  await ready;
  await closeSessionWorker();
  await closeWarmPods();
  await sessionQueue.close();
  await closeRedis();

  logger.info("Worker gracefully stopped.");
  process.exit(0);
};

process.once("SIGTERM", () => shutdown("SIGTERM"));
process.once("SIGINT", () => shutdown("SIGINT"));
