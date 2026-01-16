import { runJob } from "./apiClient";
import { closeRedis, flushRedis, redis } from "./redisClient";
import { api } from "./apiClient";
import { waitForJob } from "./waitForJob";

beforeEach(async () => {
  await flushRedis();
});

afterAll(async () => {
  await closeRedis();
});

describe("TTL expiration", () => {
  it("returns 404 after cache expires", async () => {
    const payload = { language: "javascript", code: "console.log('ttl')" };
    const job = await runJob(payload);
    await waitForJob(job.jobId, 30000);

    await redis.expire(`hash:${job.jobId}`, 0);

    await expect(api.get(`/status/${job.jobId}`)).rejects.toMatchObject({
      response: { status: 404 },
    });
  });
});
