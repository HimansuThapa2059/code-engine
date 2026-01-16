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
});
