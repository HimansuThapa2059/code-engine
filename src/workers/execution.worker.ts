import { Worker } from "bullmq";
import { Log } from "@kubernetes/client-node";
import { redis, resultCache } from "../cache/resultCache";
import { config } from "../config";
import { JobStatus } from "../types/types";
import { coreV1, kc } from "../lib/k8s";
import stream from "stream";
import { createRunnerPod, deletePod } from "../lib/k8s-runners";
import { logger } from "../logger";
import { waitForPodCompletion, waitForPodRunning } from "./exection-helpers";

const QUEUE_SIZE_KEY = "run:queue:size";
const MAX_LOG_SIZE = 100 * 1024;

export const executionWorker = new Worker(
  "run",
  async (job) => {
    const { language, code, hash } = job.data;
    let podName: string | undefined;
    let fullOutput = "";
    let logRequest: any;
    let isTruncated = false;

    await resultCache.set(
      hash,
      { status: "running", result: "" },
      config.cacheTTLSeconds,
    );

    await resultCache.publish(hash, {
      type: "status",
      status: "running",
      jobId: hash,
      output: null,
      error: null,
    });

    try {
      const base64code = Buffer.from(code, "utf-8").toString("base64");
      podName = await createRunnerPod({ language, base64code, hash });

      if (!podName) throw new Error("Failed to initialize runner pod");

      await waitForPodRunning(podName);

      const logSource = new Log(kc);
      const logStream = new stream.PassThrough();

      logStream.on("data", async (chunk) => {
        const text = chunk.toString();

        await resultCache.publish(hash, { type: "stdout", text, jobId: hash });

        if (fullOutput.length < MAX_LOG_SIZE) {
          fullOutput += text;
          await resultCache.appendLog(hash, text);
        } else if (!isTruncated) {
          isTruncated = true;
          const msg = "\n[Log truncated for size...]\n";
          fullOutput += msg;
          await resultCache.appendLog(hash, msg);
        }
      });

      logRequest = await logSource.log(
        "code-engine",
        podName,
        "runner",
        logStream,
        { follow: true, pretty: false, timestamps: false },
      );

      const finalPhase = await waitForPodCompletion(podName);

      // Brief delay to ensure log stream flushes final buffers
      await new Promise((resolve) => setTimeout(resolve, 500));
      if (logRequest) logRequest.abort();

      const isTimeout = finalPhase === "Timeout";
      const isSuccess = finalPhase === "Succeeded";
      const finalStatus: JobStatus = isTimeout
        ? "timeout"
        : isSuccess
          ? "success"
          : "error";

      let errorMessage: string | null = null;
      if (isTimeout) {
        errorMessage = `Execution timed out (Limit: ${config.codeExecTimeoutMs}ms)`;
      } else if (!isSuccess) {
        errorMessage = `Container exited with status: ${finalPhase}`;
      }

      await resultCache.set(
        hash,
        {
          status: finalStatus,
          result: fullOutput,
          ...(errorMessage ? { error: errorMessage } : {}),
        },
        config.cacheTTLSeconds,
      );

      await resultCache.publish(hash, {
        type: "status",
        status: finalStatus,
        jobId: hash,
        output: null,
        error: errorMessage,
      });
    } catch (err: any) {
      let crashLogs = "";
      if (podName) {
        try {
          const logRes = await coreV1.readNamespacedPodLog({
            name: podName,
            namespace: "code-engine",
          });
          crashLogs = logRes;

          for (const line of crashLogs.split("\n")) {
            if (line.trim()) {
              await resultCache.publish(hash, {
                type: "stderr",
                text: line + "\n",
                jobId: hash,
              });
            }
          }
        } catch (logErr) {
          logger.warn("Log fetch failed");
        }
      }

      const displayError = crashLogs ? "Runtime Error" : err.message;
      await resultCache.set(
        hash,
        { status: "error", result: crashLogs, error: displayError },
        config.cacheTTLSeconds,
      );
      await resultCache.publish(hash, {
        type: "status",
        status: "error",
        jobId: hash,
        output: null,
        error: displayError,
      });
    } finally {
      if (podName) await deletePod(podName);
      await redis.decr(QUEUE_SIZE_KEY);
    }
  },
  {
    connection: {
      host: config.redisHost,
      port: config.redisPort,
      db: config.redisDB,
      maxRetriesPerRequest: null,
    },
    concurrency: config.workerConcurrency,
    lockDuration: config.codeExecTimeoutMs + 5000,
  },
);
