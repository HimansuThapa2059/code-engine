import { coreV1, watch } from "./k8s";
import { NETWORK_TIMEOUT_SECONDS } from "./language";

const START_TIMEOUT_MS = (NETWORK_TIMEOUT_SECONDS + 15) * 1000;

export async function waitForPodRunning(podName: string): Promise<void> {
  const controller = new AbortController();
  let timer: NodeJS.Timeout | undefined;

  try {
    await new Promise<void>((resolve, reject) => {
      timer = setTimeout(
        () => reject(new Error("The pod took too long to start")),
        START_TIMEOUT_MS,
      );

      watch
        .watch(
          "/api/v1/namespaces/code-engine/pods",
          { fieldSelector: `metadata.name=${podName}` },
          (_type, pod) => {
            const phase = pod.status?.phase;
            if (phase === "Running") resolve();
            if (phase === "Failed") reject(new Error("The pod failed to start"));
          },
          () => reject(new Error("Lost the connection while the pod started")),
        )
        .then((request) => {
          controller.signal.addEventListener("abort", () => request.abort());
          if (controller.signal.aborted) request.abort();
        }, reject);
    });
  } finally {
    clearTimeout(timer);
    controller.abort();
  }
}

export async function getStopReason(
  podName: string,
): Promise<string | undefined> {
  const pod = await coreV1.readNamespacedPod({
    namespace: "code-engine",
    name: podName,
  });
  return pod.status?.containerStatuses?.find(({ name }) => name === "runner")
    ?.state?.terminated?.reason;
}
