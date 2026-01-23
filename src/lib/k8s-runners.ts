import { V1Pod } from "@kubernetes/client-node";
import fs from "fs";
import yaml from "js-yaml";
import path from "path";
import { config } from "../config";
import { languages } from "./language";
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
  const langConfig = languages[langKey];
  if (!langConfig) throw new Error(`Unsupported language: ${language}`);

  const execTimeoutSeconds = Math.ceil(config.codeExecTimeoutMs / 1000);
  const templatePath = path.resolve(
    __dirname,
    "../../k8s/templates/runner-pod.yaml",
  );

  let fileContent = fs.readFileSync(templatePath, "utf8");

  const envEntries = Object.entries(langConfig.env || {});
  const dynamicEnvYaml =
    envEntries.length > 0
      ? envEntries
          .map(([k, v]) => `        - name: ${k}\n          value: "${v}"`)
          .join("\n")
      : "";

  const filePath = `/tmp/code.${langConfig.extension}`;
  const fullRunCommand = langConfig.runCmd(filePath);

  fileContent = fileContent
    .replace(/\${LANGUAGE}/g, langKey)
    .replace(/\${IMAGE}/g, langConfig.image)
    .replace(/\${USER_CODE_B64}/g, base64code)
    .replace(/\${TIMEOUT}/g, String(execTimeoutSeconds))
    .replace(/\${CPU_LIMIT}/g, langConfig.cpuLimit)
    .replace(/\${MEM_LIMIT}/g, langConfig.memoryLimit)
    .replace(/\${COMMAND}/g, fullRunCommand)
    .replace(/\${EXT}/g, langConfig.extension)
    .replace(
      /\${PRE_RUN_SCRIPT}/g,
      langConfig.preRun ? `${langConfig.preRun} &&` : "",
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
