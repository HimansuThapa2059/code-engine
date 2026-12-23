import { runJob } from "./apiClient";
import { closeRedis, flushRedis } from "./redisClient";

beforeEach(async () => {
  await flushRedis();
});

afterAll(async () => {
  await closeRedis();
});

describe("Queue capacity", () => {
  it("rejects when queue is full", async () => {
    const requests = Array.from({ length: 50 }, (_, i) =>
      runJob({
        language: "javascript",
        code: `console.log("job-${i}")`,
      })
    );

    const results = await Promise.allSettled(requests);

    const queueFull = results.filter(
      (r) => r.status === "fulfilled" && r.value.status === "queue_full"
    );

    expect(queueFull.length).toBeGreaterThan(0);
  });

  it("keeps the limit when requests are rejected", async () => {
    const requests = Array.from({ length: 60 }, (_, i) =>
      runJob({
        language: "javascript",
        code: `console.log("limit-${i}")`,
      })
    );

    const results = await Promise.all(requests);
    const accepted = results.filter((r) => r.status !== "queue_full");

    // default limit is 20, small buffer for jobs finishing in between
    expect(accepted.length).toBeLessThanOrEqual(25);
  });
});
