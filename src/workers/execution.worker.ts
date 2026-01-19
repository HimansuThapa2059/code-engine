import { Worker } from "bullmq";
import fs from "fs";
import path from "path";
import yaml from "js-yaml";
import { V1Pod } from "@kubernetes/client-node";
import { redis, resultCache } from "../cache/resultCache";
import { config } from "../config";

import { JobStatus } from "../types/types";
import { languages } from "../lib/language";
import { coreV1 } from "../lib/k8s";

export const createRunnerPod = async ({
  language,
  base64code,
}: {
  language: string;
  base64code: string;
  hash: string;
}) => {
  const langConfig = languages[language.toLowerCase()];
  if (!langConfig) throw new Error(`Unsupported language: ${language}`);

  const execTimeoutSeconds = Math.ceil(config.codeExecTimeoutMs / 1000);
  const templatePath = path.resolve(
    __dirname,
    "../../k8s/templates/runner-pod.yaml",
  );

  let fileContent = fs.readFileSync(templatePath, "utf8");
  fileContent = fileContent
    .replace(/\${LANGUAGE}/g, language.toLowerCase())
    .replace(/\${IMAGE}/g, langConfig.image)
    .replace(/\${USER_CODE_B64}/g, base64code)
    .replace(/\${TIMEOUT}/g, String(execTimeoutSeconds));

  const pod = yaml.load(fileContent) as V1Pod;
  const res = await coreV1.createNamespacedPod({
    namespace: "code-engine",
    body: pod,
  });
  return res.metadata?.name;
};

export const getPodLogs = async (name: string) => {
  try {
    const logs = await coreV1.readNamespacedPodLog({
      namespace: "code-engine",
      name,
      limitBytes: 50000,
    });
    return logs;
  } catch (e) {
    return "";
  }
};

export const executionWorker = new Worker(
  "run",
  async (job) => {
    const { language, code, hash } = job.data;
    let podName: string | undefined;

    const notifyStatus = async (status: JobStatus, error?: string) => {
      await resultCache.publish(
        hash,
        JSON.stringify({
          type: "status",
          status,
          jobId: hash,
          ...(error ? { error } : {}),
        }),
      );
    };

    // Helper to push lines with the "Ticking" effect
    const streamLineByLine = async (text: string) => {
      const lines = text.split("\n");
      for (const line of lines) {
        if (!line) continue;
        await resultCache.publish(
          hash,
          JSON.stringify({ type: "stdout", text: line + "\n" }),
        );
        // Artificial delay ensures the OS doesn't bundle these into one packet
        await new Promise((r) => setTimeout(r, 20));
      }
    };

    try {
      // 1. Mark as Running
      await resultCache.set(
        hash,
        { status: "running", result: "" },
        config.cacheTTLSeconds,
      );
      await notifyStatus("running");

      // 2. Create Pod
      const base64code = Buffer.from(code, "utf-8").toString("base64");
      podName = await createRunnerPod({ language, base64code, hash });
      if (!podName) throw new Error("Pod creation failed");

      // 3. Wait for pod completion (Polling is actually safer for fast pods)
      let k8sStatus: string | undefined;
      const start = Date.now();
      while (Date.now() - start < config.codeExecTimeoutMs) {
        const res = await coreV1.readNamespacedPodStatus({
          namespace: "code-engine",
          name: podName,
        });
        k8sStatus = res.status?.phase;
        if (k8sStatus !== "Pending" && k8sStatus !== "Running") break;
        await new Promise((r) => setTimeout(r, 200)); // Check every 200ms
      }

      // 4. GET ALL LOGS AT ONCE (Standard K8s logs)
      const output = await getPodLogs(podName);

      // 5. STREAM THEM OUT SMOOTHLY
      await streamLineByLine(output);

      // 6. Final Save & Notify
      const isSuccess = k8sStatus === "Succeeded";
      const finalStatus: JobStatus = isSuccess ? "success" : "timeout";

      await resultCache.set(
        hash,
        {
          status: finalStatus,
          result: output,
          ...(isSuccess ? {} : { error: `Finished with status: ${k8sStatus}` }),
        },
        config.cacheTTLSeconds,
      );

      await resultCache.appendLog(hash, output);
      await notifyStatus(finalStatus);
    } catch (err: any) {
      const logs = podName ? await getPodLogs(podName) : "";
      await streamLineByLine(logs);
      await resultCache.set(
        hash,
        { status: "error", result: logs, error: err.message },
        config.cacheTTLSeconds,
      );
      await notifyStatus("error", err.message);
    } finally {
      if (podName) await deletePod(podName);
      await redis.decr("run:queue:size");
    }
  },
  {
    connection: {
      host: config.redisHost,
      port: config.redisPort,
      db: config.redisDB,
    },
    concurrency: config.workerConcurrency,
    lockDuration: config.codeExecTimeoutMs + 5000,
  },
);

async function deletePod(name: string) {
  try {
    await coreV1.deleteNamespacedPod({ namespace: "code-engine", name });
  } catch (e) {}
}
