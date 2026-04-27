import { runJob } from "./apiClient";
import { closeRedis, flushRedis } from "./redisClient";
import { waitForJob } from "./waitForJob";

beforeEach(async () => {
  await flushRedis();
});

afterAll(async () => {
  await closeRedis();
});

describe("Worker recovery", () => {
  it("does not leave job stuck in running state", async () => {
    const payload = { language: "javascript", code: "throw new Error()" };

    const job = await runJob(payload);

    const result = await waitForJob(job.jobId, 30000);

    expect(result.status).toBe("error");
    expect(result.jobId).toBe(job.jobId);
  }, 35000);
});
