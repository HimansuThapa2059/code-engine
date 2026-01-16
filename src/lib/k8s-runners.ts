import { config } from "../config";
import { coreV1 } from "./k8s";
import { languages } from "./language";
import fs from "fs";
import path from "path";
import yaml from "js-yaml";
import { V1Pod } from "@kubernetes/client-node";

interface CreateRunnerPodParams {
  language: string;
  base64code: string;
  hash: string;
}

export const createRunnerPod = async ({
  language,
  base64code,
}: CreateRunnerPodParams) => {
  const langConfig = languages[language.toLowerCase()];
  if (!langConfig) throw new Error(`Unsupported language: ${language}`);

  const execTimeoutSeconds = Math.ceil(config.codeExecTimeoutMs / 1000);

  const templatePath = path.resolve(
    __dirname,
    "../../k8s/templates/runner-pod.yaml"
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

    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error("Execution Timeout");
};

export const getPodLogs = async (name: string) => {
  const logs = await coreV1.readNamespacedPodLog({
    namespace: "code-engine",
    name,
    limitBytes: 100000,
  });
  return logs;
};

export const deletePod = async (name: string) => {
  try {
    await coreV1.deleteNamespacedPod({ namespace: "code-engine", name });
  } catch (e) {}
};
