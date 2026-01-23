import { resultCache } from "../cache/resultCache";
import { config } from "../config";
import { coreV1, watch } from "../lib/k8s";
import { JobStatus } from "../types/types";
import { StreamPacket } from "../types/api";

export const waitForPodCompletion = async (name: string): Promise<string> => {
  const start = Date.now();
  while (Date.now() - start < config.codeExecTimeoutMs) {
    const res = await coreV1.readNamespacedPodStatus({
      namespace: "code-engine",
      name,
    });
    const phase = res.status?.phase || "Unknown";
    if (phase === "Succeeded" || phase === "Failed") return phase;
    await new Promise((r) => setTimeout(r, 500));
  }
  return "Timeout";
};

export const notifyStatus = async (
  hash: string,
  status: JobStatus,
  error?: string,
) => {
  const packet: StreamPacket = {
    type: "status",
    status,
    jobId: hash,
    output: null,
    error: error || null,
  };

  await resultCache.publish(hash, packet);
};

export async function waitForPodRunning(podName: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const path = `/api/v1/namespaces/code-engine/pods`;

    const watchReq = watch.watch(
      path,
      { fieldSelector: `metadata.name=${podName}` },
      (_phase, obj) => {
        const currentPhase = obj.status?.phase;

        if (currentPhase === "Running" || currentPhase === "Succeeded") {
          watchReq.then((req) => req.abort());
          resolve();
        } else if (currentPhase === "Failed" || currentPhase === "Unknown") {
          watchReq.then((req) => req.abort());
          reject(
            new Error(`Pod entered ${currentPhase} phase before starting logs`),
          );
        }
      },
      (err) => reject(err),
    );

    setTimeout(() => {
      watchReq.then((req) => req.abort());
      reject(new Error("Timeout waiting for pod to enter Running phase"));
    }, 30000);
  });
}
