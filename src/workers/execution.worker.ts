import { Worker } from "bullmq";
import { Log } from "@kubernetes/client-node";
import { resultCache } from "../cache/resultCache";
import { config } from "../config";
import { JobError, JobStatus } from "../types/types";
import { coreV1, kc } from "../lib/k8s";
import stream from "stream";
import {
  createRunnerPod,
  deletePod,
  deletePodsOfJob,
} from "../lib/k8s-runners";
import { logger } from "../logger";
import { sleep } from "../utils/sleep";
import { waitForPodCompletion, waitForPodRunning } from "./exection-helpers";

const MAX_LOG_SIZE = 100 * 1024;
const MAX_LOG_WAIT_MS = 5000;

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

    // This may be a second try after a worker crashed
    await resultCache.clearLog(hash);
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
      await deletePodsOfJob(hash);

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
      logStream.setEncoding("utf8"); // keeps characters split between chunks whole

      let outputSaved = Promise.resolve();
      const saveOutput = (text: string) => {
        fullOutput += text;
        outputSaved = outputSaved.then(async () => {
          await resultCache.publish(hash, { type: "stdout", text, jobId: hash });
          await resultCache.appendLog(hash, text);
        });
      };

      logStream.on("data", (chunk: string) => {
        if (isTruncated) return;

        isTruncated = fullOutput.length >= MAX_LOG_SIZE;
        saveOutput(isTruncated ? "\n[Log truncated for size...]\n" : chunk);

        if (isTruncated) {
          logger.warn("Execution log truncated", {
            ...jobContext,
            podName,
            maxLogSize: MAX_LOG_SIZE,
          });
        }
      });

      const logEnded = new Promise<boolean>((resolve) =>
        logStream.on("end", () => resolve(true)),
      );

      logRequest = await logSource.log(
        "code-engine",
        podName,
        "runner",
        logStream,
        { follow: true, pretty: false, timestamps: false },
      );

      const completion = await waitForPodCompletion(podName, language);

      // The log can still be arriving after the program has stopped
      const isComplete = await Promise.race([
        logEnded,
        sleep(MAX_LOG_WAIT_MS).then(() => false),
      ]);
      logRequest.abort();

      if (!isComplete && !isTruncated) {
        saveOutput("\n[Some output may be missing...]\n");
      }
      await outputSaved;

      const isTimeout =
        completion.phase === "Timeout" ||
        completion.reason === "DeadlineExceeded" ||
        completion.message === "TIMEOUT";
      const isOutOfMemory =
        completion.reason === "OOMKilled" ||
        completion.message === "OUT_OF_MEMORY";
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
    stalledInterval: 5000, // how often to look for jobs of crashed workers
  },
);
