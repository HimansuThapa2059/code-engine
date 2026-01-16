import { config } from "../config";
import { coreV1 } from "./k8s";
import { languages } from "./language";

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
  const ttlAfterFinished = config.ttlAfterFinished;

  const pod = {
    apiVersion: "v1",
    kind: "Pod",
    metadata: {
      generateName: `run-${language.toLowerCase()}-`,
      namespace: "code-engine",
      labels: { app: "code-runner" },
    },
    spec: {
      ttlSecondsAfterFinished: ttlAfterFinished,
      activeDeadlineSeconds: execTimeoutSeconds,
      restartPolicy: "Never",
      containers: [
        {
          name: "runner",
          image: langConfig.image,
          imagePullPolicy: "IfNotPresent",
          env: [
            { name: "USER_CODE_B64", value: base64code },
            {
              name: "EXEC_TIMEOUT_SECONDS",
              value: String(execTimeoutSeconds),
            },
            { name: "MAX_OUTPUT_BYTES", value: "20000" },
          ],
          resources: {
            limits: { cpu: "200m", memory: "128Mi" },
          },
          securityContext: {
            runAsNonRoot: true,
            runAsUser: 1000,
          },
        },
      ],
    },
  };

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
