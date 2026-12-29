import { setTimeout as sleep } from "timers/promises";
import { redis } from "../cache/resultCache";
import { deleteOldPods, deletePodsOfThisWorker } from "../lib/k8s-runners";
import { closeWarmPods, refreshWarmPods } from "../lib/warm-pods";
import { logger } from "../logger";
import { executionWorker } from "./execution.worker";

const KUBERNETES_TIMEOUT_MS = 5000;

logger.info("Worker process started. Waiting for jobs.");

const cleanUp = () =>
  deleteOldPods().catch((err) =>
    logger.warn("Pod cleanup failed", { error: err.message }),
  );

const refresh = () => {
  void cleanUp();
  refreshWarmPods();
};

// The network can take a moment when the whole cluster has just started, and
// a request that hangs would keep every job waiting
async function removeOldPods() {
  for (;;) {
    const isDone = await Promise.race([
      deletePodsOfThisWorker().then(
        () => true,
        () => sleep(1000, false),
      ),
      sleep(KUBERNETES_TIMEOUT_MS, false),
    ]);
    if (isDone) return;
    logger.warn("Kubernetes is not ready, trying again");
  }
}

// Pods from before a crash must be gone before new ones are created
const ready = removeOldPods().then(() => {
  refresh();
  setInterval(refresh, 60_000);
  void executionWorker.run();
});

const shutdown = async (signal: string) => {
  logger.warn(`${signal} received: Initiating graceful worker shutdown`);

  await ready;
  await executionWorker.close();
  await closeWarmPods();

  await redis.quit();

  logger.info("Worker gracefully stopped.");
  process.exit(0);
};

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
