import { QueueEvents } from "bullmq";
import { config } from "../config";
import { runJob } from "./apiClient";
import { closeRedis, flushRedis } from "./redisClient";
import { waitForJob } from "./waitForJob";

beforeEach(async () => {
  await flushRedis();
});

afterAll(async () => {
  await closeRedis();
});

describe("Parallel deduplication", () => {
  it("deduplicates identical code under concurrency", async () => {
    const payload = { language: "javascript", code: "console.log('x')" };

    const jobs = await Promise.all(
      Array.from({ length: 10 }, () => runJob(payload))
    );
    const results = await Promise.all(jobs.map((j) => waitForJob(j.jobId)));

    expect(new Set(jobs.map((j) => j.jobId)).size).toBe(1);
    expect(new Set(results.map((r) => r.jobId)).size).toBe(1);
    expect(results[0].status).toBe("success");
    expect(results[0].result).toContain("x");

    const jobIds = await Promise.all(
      jobs.map((j) => waitForJob(j.jobId).then((r) => r.jobId))
    );

    expect(new Set(jobIds).size).toBe(1);
  });

  it("runs the code only once", async () => {
    const events = new QueueEvents("run", {
      lastEventId: "0-0", // also reads events from before it was ready
      connection: {
        host: config.redisHost,
        port: config.redisPort,
        db: config.redisDB,
        ...(config.redisPassword && { password: config.redisPassword }),
      },
    });
    await events.waitUntilReady();

    const started: string[] = [];
    events.on("active", ({ jobId }) => started.push(jobId));

    try {
      const jobs = await Promise.all(
        Array.from({ length: 10 }, () =>
          runJob({
            language: "javascript",
            code: "setTimeout(() => console.log('once'), 1000)",
          }),
        ),
      );
      const result = await waitForJob(jobs[0].jobId);

      expect(result.result).toBe("once\n");
      await new Promise((resolve) => setTimeout(resolve, 500));
      expect(started.filter((id) => id === jobs[0].jobId)).toHaveLength(1);
    } finally {
      await events.close();
    }
  }, 45000);
});
