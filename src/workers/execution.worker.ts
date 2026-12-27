import { Worker } from "bullmq";
import { Log } from "@kubernetes/client-node";
import { redis, resultCache } from "../cache/resultCache";
import { config } from "../config";
import { JobError, JobStatus } from "../types/types";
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
      { status: "running", result: "", error: null, exitCode: null },
      config.cacheTTLSeconds,
    );

    await resultCache.publish(hash, {
      type: "status",
      status: "running",
      jobId: hash,
      error: null,
      exitCode: null,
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

      const completion = await waitForPodCompletion(podName, language);

      // Brief delay to ensure log stream flushes final buffers
      await new Promise((resolve) => setTimeout(resolve, 500));
      if (logRequest) logRequest.abort();

      const isTimeout =
        completion.phase === "Timeout" ||
        completion.reason === "DeadlineExceeded" ||
        completion.exitCode === 124 ||
        completion.exitCode === 143;
      const isOutOfMemory =
        completion.reason === "OOMKilled" || completion.exitCode === 137;
      const isSuccess = completion.phase === "Succeeded";
      const finalStatus: JobStatus = isTimeout
        ? "timeout"
        : isSuccess
          ? "success"
          : "error";

      // The exit code of a timeout comes from the runner, not the user code
      const exitCode = isTimeout ? null : (completion.exitCode ?? null);

      let error: JobError | null = null;
      if (isTimeout) {
        error = {
          code: "TIMEOUT",
          message: `Execution timed out (Limit: ${config.codeExecTimeoutMs}ms)`,
        };
      } else if (isOutOfMemory) {
        error = { code: "OUT_OF_MEMORY", message: "Memory limit exceeded" };
      } else if (!isSuccess) {
        error = {
          code: "RUNTIME_ERROR",
          message:
            exitCode === null
              ? "The program stopped unexpectedly"
              : `The program stopped with exit code ${exitCode}`,
        };
      }

      await resultCache.set(
        hash,
        {
          status: finalStatus,
          result: fullOutput,
          error,
          exitCode,
        },
        config.cacheTTLSeconds,
      );

      await resultCache.publish(hash, {
        type: "status",
        status: finalStatus,
        jobId: hash,
        error,
        exitCode,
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
            container: "runner",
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

      const error: JobError = {
        code: "INTERNAL_ERROR",
        message: "Something went wrong while running the code",
      };
      await resultCache.set(
        hash,
        { status: "error", result: crashLogs, error, exitCode: null },
        config.cacheTTLSeconds,
      );
      await resultCache.publish(hash, {
        type: "status",
        status: "error",
        jobId: hash,
        error,
        exitCode: null,
      });

      logger.error("Execution failed", {
        ...jobContext,
        podName: podName ?? null,
        error: err.message,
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
