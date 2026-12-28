import { execFileSync } from "node:child_process";
import { Worker } from "bullmq";
import { config } from "../config";
import { runJob } from "./apiClient";
import { closeRedis, flushRedis, redis } from "./redisClient";
import { waitForJob } from "./waitForJob";

const kubectl = (...args: string[]) =>
  execFileSync("kubectl", ["--namespace", "code-engine", ...args]).toString();

// Takes a job and never finishes it, like a worker that crashed
const crashingWorker = new Worker("run", null, {
  connection: {
    host: config.redisHost,
    port: config.redisPort,
    db: config.redisDB,
    maxRetriesPerRequest: null,
    ...(config.redisPassword && { password: config.redisPassword }),
  },
  lockDuration: 3000,
});

// More jobs than the real workers can take, so one is left for the crash
async function crashDuringJob() {
  await Promise.all(
    Array.from({ length: 15 }, (_, i) =>
      runJob({
        language: "javascript",
        code: `setTimeout(() => console.log("run ${i}"), 2000);`,
      }),
    ),
  );

  const job = await crashingWorker.getNextJob("crashed", { block: false });
  if (!job) throw new Error("There was no job left for the crash");
  return job.data as { hash: string; code: string };
}

beforeEach(async () => {
  await flushRedis();
});

afterAll(async () => {
  await crashingWorker.close(true);
  await closeRedis();
});

describe("Worker crash recovery", () => {
  it("runs the job again without old output or old pods", async () => {
    const { hash, code } = await crashDuringJob();
    await redis.set(`logs:${hash}`, "output of the crashed run\n");
    kubectl(
      "run",
      "crashed-run",
      "--image=code-engine/runner-javascript:latest",
      "--image-pull-policy=IfNotPresent",
      `--labels=app=code-runner,job=${hash.slice(0, 63)}`,
      '--overrides={"spec":{"terminationGracePeriodSeconds":0}}',
      "--command",
      "--",
      "sleep",
      "100",
    );

    const result = await waitForJob(hash, 50000);
    expect(result.status).toBe("success");
    expect(result.result).toBe(`run ${code.match(/run (\d+)/)?.[1]}\n`);

    expect(
      kubectl("get", "pod", "crashed-run", "--ignore-not-found", "-o", "name"),
    ).toBe("");
  }, 60000);
});
