import { Worker } from "bullmq";
import { resultCache } from "../cache/resultCache";
import { config } from "../config";
import { deletePod } from "../lib/k8s-runners";
import { getRunTimeoutMs } from "../lib/language";
import { PodUnreachableError, runInPod, RunResult } from "../lib/run-in-pod";
import { takePod } from "../lib/warm-pods";
import { logger } from "../logger";
import { CachedResult, JobError } from "../types/types";

const MAX_LOG_SIZE = 100 * 1024;

function toResult({ exitCode, reason }: RunResult): Omit<CachedResult, "result"> {
  if (reason === "TIMEOUT") {
    // The exit code of a timeout comes from the runner, not the user code
    return {
      status: "timeout",
      error: {
        code: "TIMEOUT",
        message: `Execution timed out (Limit: ${config.codeExecTimeoutMs}ms)`,
      },
      exitCode: null,
    };
  }
  if (reason === "OUT_OF_MEMORY") {
    return {
      status: "error",
      error: { code: "OUT_OF_MEMORY", message: "Memory limit exceeded" },
      exitCode,
    };
  }
  if (exitCode !== 0) {
    return {
      status: "error",
      error: {
        code: "RUNTIME_ERROR",
        message: `The program stopped with exit code ${exitCode}`,
      },
      exitCode,
    };
  }
  return { status: "success", error: null, exitCode };
}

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
    let isTruncated = false;
    let outputSaved = Promise.resolve();

    const saveOutput = (text: string) => {
      fullOutput += text;
      const output = fullOutput;

      outputSaved = outputSaved.then(async () => {
        await resultCache.appendLog(hash, text, output);
        await resultCache.notify(hash);
      });
    };

    const onOutput = (text: string) => {
      if (isTruncated) return;

      isTruncated = fullOutput.length >= MAX_LOG_SIZE;
      saveOutput(isTruncated ? "\n[Log truncated for size...]\n" : text);
    };

    const run = async () => {
      podName = await takePod(language);
      logger.info("Runner pod ready", { ...jobContext, podName });
      return runInPod(podName, code, getRunTimeoutMs(language), onOutput);
    };

    logger.info("Execution started", jobContext);

    // This may be a second try after a worker crashed
    await resultCache.clearLog(hash);
    await resultCache.set(
      hash,
      { status: "running", result: "", error: null, exitCode: null },
      config.cacheTTLSeconds,
    );

    await resultCache.notify(hash);

    try {
      const runResult = await run().catch((err) => {
        // A waiting pod can disappear, for example with its node
        if (!(err instanceof PodUnreachableError)) throw err;
        logger.warn("Pod unreachable, trying another one", {
          ...jobContext,
          podName,
        });
        if (podName) void deletePod(podName);
        return run();
      });
      await outputSaved;

      const result = toResult(runResult);
      await resultCache.set(
        hash,
        { ...result, result: fullOutput },
        config.cacheTTLSeconds,
      );
      await resultCache.notify(hash);

      logger.info("Execution finished", {
        ...jobContext,
        podName,
        finalStatus: result.status,
        ...runResult,
      });
    } catch (err: any) {
      const error: JobError = {
        code: "INTERNAL_ERROR",
        message: "Something went wrong while running the code",
      };
      await resultCache.set(
        hash,
        { status: "error", result: fullOutput, error, exitCode: null },
        config.cacheTTLSeconds,
      );
      await resultCache.notify(hash);

      logger.error("Execution failed", {
        ...jobContext,
        podName: podName ?? null,
        error: err.message,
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
    autorun: false, // started once old pods are gone
    concurrency: config.workerConcurrency,
    lockDuration: config.codeExecTimeoutMs + 5000,
    stalledInterval: 5000, // how often to look for jobs of crashed workers
  },
);
