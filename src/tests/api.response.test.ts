import { api, runJob } from "./apiClient";
import { closeRedis, flushRedis, redis } from "./redisClient";
import { waitForJob } from "./waitForJob";

const request = { validateStatus: () => true };

beforeEach(async () => {
  await flushRedis();
});

afterAll(async () => {
  await closeRedis();
});

describe("API responses", () => {
  it.each([
    ["unknown route", "GET", "/nope", undefined, 404, "ROUTE_NOT_FOUND"],
    ["unknown job", "GET", "/status/nope", undefined, 404, "JOB_NOT_FOUND"],
    ["invalid JSON", "POST", "/run", "{bad", 400, "INVALID_JSON"],
    ["unsupported language", "POST", "/run", '{"language":"x","code":"x"}', 400, "INVALID_REQUEST"],
    ["broken URL", "GET", "/status/%E0%A4%A", undefined, 400, "INVALID_REQUEST"],
    ["large body", "POST", "/run", `"${"x".repeat(60_000)}"`, 413, "REQUEST_TOO_LARGE"],
  ])("uses the same error format for %s", async (_name, method, url, data, status, code) => {
    const res = await api.request({
      ...request,
      method,
      url,
      data,
      headers: { "Content-Type": "application/json" },
      transformRequest: (body) => body,
    });

    expect(res.status).toBe(status);
    expect(res.data).toMatchObject({
      success: false,
      error: { code, message: expect.any(String) },
    });
  });

  it("rejects an unsupported charset", async () => {
    const res = await api.post("/run", "{}", {
      ...request,
      headers: { "Content-Type": "application/json; charset=x" },
    });

    expect(res.status).toBe(415);
    expect(res.data.error.code).toBe("INVALID_REQUEST");
  });

  it("ignores the letter case of the language", async () => {
    const code = "print('case')";
    const first = await runJob({ language: "python", code });
    const second = await runJob({ language: "Python", code });

    expect(second.jobId).toBe(first.jobId);
  });

  it("runs the code exactly as it was sent", async () => {
    const job = await runJob({ language: "python", code: "  print('x')" });
    const result = await waitForJob(job.jobId);

    expect(result.result).toContain("IndentationError");
  });

  it("returns 503 with Retry-After when the queue is full", async () => {
    await redis.set("run:queue:size", 1000);

    const res = await api.post(
      "/run",
      { language: "python", code: "print('full')" },
      request,
    );

    expect(res.status).toBe(503);
    expect(Number(res.headers["retry-after"])).toBeGreaterThan(0);
    expect(res.data.error.code).toBe("QUEUE_FULL");
  });

  it("returns the exit code and tells if the result is cached", async () => {
    const payload = { language: "python", code: "import sys\nsys.exit(3)" };
    const failed = {
      status: "error",
      error: { code: "RUNTIME_ERROR" },
      exitCode: 3,
    };

    const job = await runJob(payload);
    expect(job.cached).toBe(false);
    expect(await waitForJob(job.jobId)).toMatchObject(failed);
    expect(await runJob(payload)).toMatchObject({ ...failed, cached: true });
  });
});
