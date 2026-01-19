import { PassThrough } from "stream";
import fs from "fs";
import path from "path";
import yaml from "js-yaml";
import { Log, V1Pod } from "@kubernetes/client-node";
import { resultCache } from "../cache/resultCache";
import { logger } from "../logger";
import { config } from "../config";
import { languages } from "../lib/language";
import { coreV1, kc } from "./k8s";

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

export const waitForPodCompletion = async (name: string, timeoutMs: number) => {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const res = await coreV1.readNamespacedPodStatus({
      namespace: "code-engine",
      name,
    });
    const phase = res.status?.phase;
    if (phase !== "Pending" && phase !== "Running") return phase;

    // 🚩 Speed up the check loop (100ms)
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error("Execution Timeout");
};

export const getPodLogs = async (name: string) => {
  try {
    const logs = await coreV1.readNamespacedPodLog({
      namespace: "code-engine",
      name,
      limitBytes: 20000,
    });
    return logs;
  } catch (e) {
    return "";
  }
};
export const streamPodLogs = async (podName: string, hash: string) => {
  const log = new Log(kc);
  const logStream = new PassThrough();

  logStream.on("data", async (chunk: Buffer) => {
    const data = chunk.toString();
    const lines = data.split("\n");

    for (const line of lines) {
      if (!line) continue;

      await resultCache.publish(
        hash,
        JSON.stringify({
          type: "stdout",
          text: line + "\n",
        }),
      );

      await new Promise((r) => setTimeout(r, 5));
    }

    await resultCache.appendLog(hash, data);
  });

  log
    .log("code-engine", podName, "runner", logStream, {
      follow: true,
      pretty: false,
      timestamps: false,
    })
    .catch((err) => logger.error(`K8s Log Stream Error: ${err}`));

  return logStream;
};

export const deletePod = async (name: string) => {
  try {
    await coreV1.deleteNamespacedPod({ namespace: "code-engine", name });
  } catch (e) {}
};
