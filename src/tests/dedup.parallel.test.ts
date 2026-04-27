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
});
