import { api, runJob } from "./apiClient";
import { closeRedis } from "./redisClient";
import { waitForJob } from "./waitForJob";

afterAll(async () => {
  await closeRedis();
});

describe("Status endpoint", () => {
  it("returns job status by hash", async () => {
    const payload = { language: "ts", code: "console.log('status')" };

    const job = await runJob(payload);
    const result = await waitForJob(job.jobId);
    const statusRes = await api.get(`/status/${job.jobId}`);

    expect(statusRes.data.data.status).toBe(result.status);
  });
});
