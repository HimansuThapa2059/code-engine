import { V1Pod } from "@kubernetes/client-node";
import fs from "fs";
import yaml from "js-yaml";
import path from "path";
import { config } from "../config";
import {
  getLanguage,
  getPodTimeoutSeconds,
  NETWORK_TIMEOUT_SECONDS,
} from "./language";
import { coreV1 } from "./k8s";

export const createRunnerPod = async ({
  language,
  base64code,
}: {
  language: string;
  base64code: string;
  hash: string;
}) => {
  const langKey = language.toLowerCase();
  const langConfig = getLanguage(language);

  const execTimeoutSeconds = Math.ceil(config.codeExecTimeoutMs / 1000);
  const podTimeoutSeconds = getPodTimeoutSeconds(language);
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
    .replace(/\${IMAGE}/g, langConfig.image)
    .replace(/\${USER_CODE_B64}/g, base64code)
    .replace(/\${RUN_TIMEOUT}/g, String(execTimeoutSeconds))
    .replace(/\${POD_TIMEOUT}/g, String(podTimeoutSeconds))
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

  return res.metadata?.name;
};

export const deletePod = async (name: string) => {
  try {
    await coreV1.deleteNamespacedPod({ namespace: "code-engine", name });
  } catch (e) {}
};
