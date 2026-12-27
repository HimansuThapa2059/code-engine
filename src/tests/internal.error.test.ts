import { hashCode } from "../utils/createHash";
import { runJob } from "./apiClient";
import { closeRedis, flushRedis, redis } from "./redisClient";
import { waitForJob } from "./waitForJob";

beforeEach(async () => {
  await flushRedis();
});

afterAll(async () => {
  await closeRedis();
});

const save = (hash: string, code: string) =>
  redis.set(
    `hash:${hash}`,
    JSON.stringify({
      status: "error",
      result: "",
      error: { code, message: "Failed" },
      exitCode: null,
    }),
    "EX",
    60,
  );

describe("Saved failures", () => {
  it("runs the code again after an internal error", async () => {
    const payload = { language: "javascript", code: "console.log('retry')" };
    const hash = hashCode(payload.language, payload.code);
    await save(hash, "INTERNAL_ERROR");
    await redis.set(`logs:${hash}`, "old output\n");

    const jobs = await Promise.all([runJob(payload), runJob(payload)]);
    expect(jobs.map((job) => job.cached)).toEqual([false, false]);

    const result = await waitForJob(hash, 25000);
    expect(result.status).toBe("success");
    expect(result.result).toBe("retry\n");
  }, 30000);

  it("keeps errors caused by the code", async () => {
    const payload = { language: "javascript", code: "process.exit(1)" };
    await save(hashCode(payload.language, payload.code), "RUNTIME_ERROR");

    const job = await runJob(payload);
    expect(job.cached).toBe(true);
    expect(job.error.code).toBe("RUNTIME_ERROR");
  });
});
