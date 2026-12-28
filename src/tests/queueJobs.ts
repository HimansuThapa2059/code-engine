import { runQueue } from "../queues/run.queue";
import { hashCode } from "../utils/createHash";

// Adds jobs without the API, as if every one came from another person
export async function queueJobs(
  language: string,
  codes: string[],
): Promise<string[]> {
  return Promise.all(
    codes.map(async (code, i) => {
      const hash = hashCode(language, code);
      await runQueue.add(
        "run",
        { language, code, hash, client: `test-${i}` },
        { jobId: hash, removeOnComplete: true, removeOnFail: true },
      );
      return hash;
    }),
  );
}

export async function closeQueue() {
  await runQueue.close();
}
