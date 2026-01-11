import { runJob } from "./apiClient";
import { closeRedis, flushRedis } from "./redisClient";
import { waitForJob } from "./waitForJob";

beforeEach(async () => {
  await flushRedis();
});

afterAll(async () => {
  await closeRedis();
});

describe("Unique hash stress", () => {
  it("creates unique jobs for different code", async () => {
    const iterations = 10;
    const submittedJobIds: string[] = [];

    for (let i = 0; i < iterations; i++) {
      const payload = {
        language: "ts",
        code: `console.log("stress-${i}-${process.hrtime.bigint()}-${Math.random()}")`,
      };

      const response = await runJob(payload);

      if (!response || !response.jobId) {
        throw new Error(`Server failed to return jobId for index ${i}`);
      }

      submittedJobIds.push(response.jobId);
    }

    const results = await Promise.all(
      submittedJobIds.map((id) => waitForJob(id, 30000))
    );

    const resultIds = results.map((r) => r.jobId);
    const uniqueIds = new Set(resultIds);

    expect(uniqueIds.size).toBe(iterations);

    expect(resultIds.sort()).toEqual(submittedJobIds.sort());
  }, 40000);
});
