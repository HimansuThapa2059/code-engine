import { config } from "../config";
import { api } from "./apiClient";
import { closeQueue, queueJobs } from "./queueJobs";
import { closeRedis, flushRedis } from "./redisClient";

const run = (code: string) =>
  api.post(
    "/run",
    { language: "javascript", code },
    { validateStatus: () => true },
  );

const fillQueue = (count: number) =>
  queueJobs(
    "javascript",
    Array.from({ length: count }, (_, i) => `setTimeout(() => {}, 3000); // ${i}`),
  );

beforeEach(async () => {
  await flushRedis();
});

afterAll(async () => {
  await closeQueue();
  await closeRedis();
});

describe("Queue capacity", () => {
  it("accepts jobs up to the limit and rejects the rest", async () => {
    await fillQueue(config.maxQueueSize - 1);

    const accepted = await run("console.log('last place')");
    expect(accepted.status).toBe(202);

    const rejected = await run("console.log('one too many')");
    expect(rejected.status).toBe(503);
    expect(rejected.data.error.code).toBe("QUEUE_FULL");
    expect(Number(rejected.headers["retry-after"])).toBeGreaterThan(0);
  });

  it("rejects every copy of the same code when the queue is full", async () => {
    await fillQueue(config.maxQueueSize);

    const copies = await Promise.all(
      Array.from({ length: 5 }, () => run("console.log('same')")),
    );
    expect(copies.map((res) => res.status)).toEqual([503, 503, 503, 503, 503]);
  });
});
