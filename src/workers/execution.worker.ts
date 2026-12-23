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
    const jobContext = {
      jobId: hash,
      language,
      queueJobId: job.id,
    };
    let podName: string | undefined;
    let fullOutput = "";
    let logRequest: any;
    let isTruncated = false;

    logger.info("Execution started", jobContext);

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

      logger.info("Runner pod created", {
        ...jobContext,
        podName,
      });

      await waitForPodRunning(podName);

      logger.info("Runner pod entered running state", {
        ...jobContext,
        podName,
      });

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
          logger.warn("Execution log truncated", {
            ...jobContext,
            podName,
            maxLogSize: MAX_LOG_SIZE,
          });
        }
      });

      logRequest = await logSource.log(
        "code-engine",
        podName,
        "runner",
        logStream,
        { follow: true, pretty: false, timestamps: false },
      );

      const completion = await waitForPodCompletion(podName);

      // Brief delay to ensure log stream flushes final buffers
      await new Promise((resolve) => setTimeout(resolve, 500));
      if (logRequest) logRequest.abort();

      const isTimeout =
        completion.phase === "Timeout" ||
        completion.reason === "DeadlineExceeded" ||
        completion.exitCode === 124 ||
        completion.exitCode === 143;
      const isOutOfMemory = completion.reason === "OOMKilled";
      const isSuccess = completion.phase === "Succeeded";
      const finalStatus: JobStatus = isTimeout
        ? "timeout"
        : isSuccess
          ? "success"
          : "error";

      let errorMessage: string | null = null;
      if (isTimeout) {
        errorMessage = `Execution timed out (Limit: ${config.codeExecTimeoutMs}ms)`;
      } else if (isOutOfMemory) {
        errorMessage = "Memory limit exceeded";
      } else if (!isSuccess) {
        errorMessage =
          completion.reason && completion.exitCode !== undefined
            ? `Container exited with status: ${completion.phase} (${completion.reason}, exit ${completion.exitCode})`
            : completion.reason
              ? `Container exited with status: ${completion.phase} (${completion.reason})`
              : `Container exited with status: ${completion.phase}`;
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

      logger.info("Execution finished", {
        ...jobContext,
        podName,
        finalStatus,
        phase: completion.phase,
        reason: completion.reason ?? null,
        exitCode: completion.exitCode ?? null,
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
          logger.warn("Log fetch failed", {
            ...jobContext,
            podName,
          });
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

      logger.error("Execution failed", {
        ...jobContext,
        podName: podName ?? null,
        error: displayError,
        hasCrashLogs: Boolean(crashLogs),
      });
    } finally {
      if (podName) {
        await deletePod(podName);
        logger.debug("Runner pod deleted", {
          ...jobContext,
          podName,
        });
      }
      await redis.decr(QUEUE_SIZE_KEY);
    }
  },
  {
    connection: {
      host: config.redisHost,
      port: config.redisPort,
      db: config.redisDB,
      maxRetriesPerRequest: null,
      ...(config.redisPassword && { password: config.redisPassword }),
    },
    concurrency: config.workerConcurrency,
    lockDuration: config.codeExecTimeoutMs + 5000,
  },
);
