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
    const payload = { language: "javascript", code: "42" };

    const job = await runJob(payload);
    await waitForJob(job.jobId);

    const cachedJob = await runJob(payload);
    const status = await waitForJob(cachedJob.jobId);

    expect(cachedJob.cached).toBe(true);
    expect(["success", "error"]).toContain(status.status);
  });
});
