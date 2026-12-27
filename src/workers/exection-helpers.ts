import { coreV1, watch } from "../lib/k8s";
import { getPodTimeoutSeconds } from "../lib/language";

export type PodCompletion = {
  phase: string;
  reason?: string;
  exitCode?: number;
  message?: string;
};

export const waitForPodCompletion = async (
  name: string,
  language: string,
): Promise<PodCompletion> => {
  const start = Date.now();
  const podWaitTimeoutMs = getPodTimeoutSeconds(language) * 1000;

  while (Date.now() - start < podWaitTimeoutMs) {
    const res = await coreV1.readNamespacedPodStatus({
      namespace: "code-engine",
      name,
    });
    const phase = res.status?.phase || "Unknown";
    const terminated = res.status?.containerStatuses?.find(
      (container) => container.name === "runner",
    )?.state?.terminated;

    if (phase === "Succeeded" || phase === "Failed") {
      const reason = res.status?.reason ?? terminated?.reason;
      const exitCode = terminated?.exitCode;
      const message = terminated?.message?.trim();

      return {
        phase,
        ...(reason ? { reason } : {}),
        ...(exitCode !== undefined ? { exitCode } : {}),
        ...(message ? { message } : {}),
      };
    }
    await new Promise((r) => setTimeout(r, 500));
  }

  return { phase: "Timeout" };
};

export async function waitForPodRunning(podName: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const path = `/api/v1/namespaces/code-engine/pods`;

    const watchReq = watch.watch(
      path,
      { fieldSelector: `metadata.name=${podName}` },
      (_phase, obj) => {
        const currentPhase = obj.status?.phase;

        // Fast failing code can skip "Running", completion check handles it
        if (["Running", "Succeeded", "Failed"].includes(currentPhase)) {
          watchReq.then((req) => req.abort());
          resolve();
        } else if (currentPhase === "Unknown") {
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
