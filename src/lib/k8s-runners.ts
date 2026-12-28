import { V1Pod } from "@kubernetes/client-node";
import fs from "fs";
import os from "os";
import yaml from "js-yaml";
import path from "path";
import { config } from "../config";
import {
  getLanguage,
  NETWORK_TIMEOUT_SECONDS,
} from "./language";
import { coreV1 } from "./k8s";

// Kubernetes stops a pod at this age, whether it was used or not
export const MAX_POD_AGE_MS = 15 * 60 * 1000;

const workerLabel = os
  .hostname()
  .replace(/[^a-zA-Z0-9]+/g, "-")
  .slice(0, 63)
  .replace(/^-|-$/g, "");

export const createRunnerPod = async (language: string): Promise<string> => {
  const langKey = language.toLowerCase();
  const langConfig = getLanguage(language);

  const execTimeoutSeconds = Math.ceil(config.codeExecTimeoutMs / 1000);
  const templatePath = path.resolve(
    __dirname,
    "../../k8s/templates",
    "runner-pod-custom.yaml",
  );

  let fileContent = fs.readFileSync(templatePath, "utf8");

  const envEntries = Object.entries(langConfig.env || {});
  const dynamicEnvYaml =
    envEntries.length > 0
      ? envEntries
          .map(([k, v]) => `        - name: ${k}\n          value: "${v}"`)
          .join("\n")
      : "";

  fileContent = fileContent
    .replace(/\${LANGUAGE}/g, langKey)
    .replace(/\${WORKER}/g, workerLabel)
    .replace(/\${IMAGE}/g, langConfig.image)
    .replace(/\${RUN_TIMEOUT}/g, String(execTimeoutSeconds))
    .replace(/\${MAX_AGE}/g, String(MAX_POD_AGE_MS / 1000))
    .replace(/\${NETWORK_TIMEOUT}/g, String(NETWORK_TIMEOUT_SECONDS))
    .replace(/\${CPU_LIMIT}/g, langConfig.cpuLimit)
    .replace(/\${MEM_LIMIT}/g, langConfig.memoryLimit)
    .replace(/\${FILE_NAME}/g, langConfig.fileName)
    .replace(
      /\${COMPILE_TIMEOUT}/g,
      String(langConfig.compileTimeoutSeconds ?? 0),
    )
    .replace("${DYNAMIC_ENV}", dynamicEnvYaml);

  const pod = yaml.load(fileContent) as V1Pod;

  const res = await coreV1.createNamespacedPod({
    namespace: "code-engine",
    body: pod,
  });

  const name = res.metadata?.name;
  if (!name) throw new Error("Failed to create a runner pod");
  return name;
};

export const deletePod = async (name: string) => {
  try {
    await coreV1.deleteNamespacedPod({ namespace: "code-engine", name });
  } catch (e) {}
};

async function deletePods(
  labelSelector: string,
  shouldDelete: (pod: V1Pod) => boolean = () => true,
) {
  const { items } = await coreV1.listNamespacedPod({
    namespace: "code-engine",
    labelSelector,
  });

  await Promise.all(
    items
      .filter(shouldDelete)
      .map((pod) => deletePod(pod.metadata?.name ?? "")),
  );
}

// A worker that crashed can't delete its own pods
export const deletePodsOfThisWorker = () =>
  deletePods(`app=code-runner,worker=${workerLabel}`);

export const deleteOldPods = () =>
  deletePods("app=code-runner", (pod) => {
    const created = pod.metadata?.creationTimestamp?.getTime() ?? Date.now();
    return Date.now() - created > MAX_POD_AGE_MS;
  });
