import { config } from "../config";
import { logger } from "../logger";
import { createRunnerPod, deletePod, MAX_POD_AGE_MS } from "./k8s-runners";
import { waitForPodRunning } from "./pod-status";
import { languages } from "./language";

type WarmPod = { name: Promise<string>; createdAt: number };

// Leaves enough time for a full run before Kubernetes stops the pod
const MAX_WAITING_MS = MAX_POD_AGE_MS - 5 * 60 * 1000;

const waiting = new Map<string, WarmPod[]>();
let isClosed = false;

async function startPod(language: string): Promise<string> {
  const name = await createRunnerPod(language);

  try {
    await waitForPodRunning(name);
    return name;
  } catch (err) {
    await deletePod(name);
    throw err;
  }
}

function fill(language: string) {
  const pods = waiting.get(language) ?? [];
  waiting.set(language, pods);

  while (!isClosed && pods.length < config.warmPodsPerLanguage) {
    const pod = { name: startPod(language), createdAt: Date.now() };
    pods.push(pod);

    pod.name.catch((err) => {
      // Tried again by the next refresh
      const index = pods.indexOf(pod);
      if (index !== -1) pods.splice(index, 1);
      logger.warn("Warm pod failed", { language, error: err.message });
    });
  }
}

// Gives a pod that nobody has used, and starts the next one
export async function takePod(language: string): Promise<string> {
  const pod = waiting.get(language)?.shift();
  fill(language);

  return pod ? pod.name.catch(() => startPod(language)) : startPod(language);
}

const discard = (pods: WarmPod[]) =>
  Promise.all(pods.map((pod) => pod.name.then(deletePod, () => {})));

// Replaces pods that waited too long and pods that failed to start
export function refreshWarmPods() {
  for (const language of Object.keys(languages)) {
    const pods = waiting.get(language) ?? [];
    const isOld = (pod: WarmPod) => Date.now() - pod.createdAt > MAX_WAITING_MS;

    void discard(pods.filter(isOld));
    waiting.set(
      language,
      pods.filter((pod) => !isOld(pod)),
    );
    fill(language);
  }
}

export async function closeWarmPods() {
  isClosed = true;
  await Promise.all([...waiting.values()].map(discard));
  waiting.clear();
}
