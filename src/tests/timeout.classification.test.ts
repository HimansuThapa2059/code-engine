import { runJob } from "./apiClient";
import { closeRedis, flushRedis } from "./redisClient";
import { waitForJob } from "./waitForJob";

beforeEach(async () => {
  await flushRedis();
});

afterAll(async () => {
  await closeRedis();
});

describe("Timeout classification", () => {
  it("marks infinite loops as timeout instead of generic error", async () => {
    const payload = {
      language: "javascript",
      code: [
        "let i = 0;",
        "setInterval(() => {",
        "  i += 1;",
        "  console.log(`loop ${i}`);",
        "}, 1000);",
      ].join("\n"),
    };

    const job = await runJob(payload);
    const result = await waitForJob(job.jobId, 25000);

    expect(result.status).toBe("timeout");
    expect(result.error).toContain("timed out");
    expect(result.result).toContain("loop 1");
  }, 30000);
});
