import { runJob } from "./apiClient";
import { closeRedis, flushRedis } from "./redisClient";
import { waitForJob } from "./waitForJob";

beforeEach(async () => {
  await flushRedis();
});

afterAll(async () => {
  await closeRedis();
});

describe("Cache hit after completion", () => {
  it("returns cached result after job finishes", async () => {
    const payload = {
      language: "javascript",
      code: "console.log('cached result')",
    };

    const job = await runJob(payload);
    const firstResult = await waitForJob(job.jobId);

    const cachedJob = await runJob(payload);
    const cachedResult = await waitForJob(cachedJob.jobId);

    expect(cachedJob.cached).toBe(true);
    expect(cachedJob.jobId).toBe(job.jobId);
    expect(firstResult.status).toBe("success");
    expect(cachedResult.status).toBe("success");
    expect(cachedResult.result).toContain("cached result");
  });
});
