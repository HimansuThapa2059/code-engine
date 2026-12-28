import { config } from "../config";
import { getNetwork } from "../utils/client";
import { api } from "./apiClient";
import { closeRedis, flushRedis } from "./redisClient";
import { waitForJob } from "./waitForJob";

const sendRuns = (count: number) =>
  Promise.all(
    // Invalid code still counts, and doesn't need a pod
    Array.from({ length: count }, (_, i) =>
      api.post(
        "/run",
        { language: "javascript", code: "" },
        {
          validateStatus: () => true,
          headers: { "X-Forwarded-For": `10.0.0.${i}` },
        },
      ),
    ),
  );

beforeEach(async () => {
  await flushRedis();
});

afterAll(async () => {
  await flushRedis();
  await closeRedis();
});

describe("Limits per client", () => {
  it("stops a client that sends too many runs", async () => {
    const allowed = await sendRuns(config.maxRunsPerMinute);
    expect(new Set(allowed.map((res) => res.status))).toEqual(new Set([400]));

    // A fake address in the header must not help
    const [blocked] = await sendRuns(1);
    expect(blocked?.status).toBe(429);
    expect(blocked?.data.error.code).toBe("TOO_MANY_REQUESTS");

    const retryAfter = Number(blocked?.headers["retry-after"]);
    expect(retryAfter).toBeGreaterThan(0);
    expect(retryAfter).toBeLessThanOrEqual(60);
  });

  it("doesn't block reading results", async () => {
    await sendRuns(config.maxRunsPerMinute + 1);

    const res = await api.get("/status/nope", { validateStatus: () => true });
    expect(res.status).toBe(404);
  });

  it("limits how many programs run at the same time", async () => {
    const run = (code: string) =>
      api.post(
        "/run",
        { language: "javascript", code },
        { validateStatus: () => true },
      );
    const code = (i: number) => `setTimeout(() => {}, 2000); // ${i}`;

    const results = [];
    for (let i = 0; i <= config.maxRunsAtOnce; i++) {
      results.push(await run(code(i)));
    }

    const refused = results.pop();
    expect(results.every((res) => res.status === 202)).toBe(true);
    expect(refused?.status).toBe(429);
    expect(refused?.data.error.code).toBe("TOO_MANY_RUNNING");

    // Asking again for a program that is already running is fine
    expect((await run(code(0))).status).toBe(202);

    await waitForJob(results[0]?.data.data.jobId);
    expect((await run(code(99))).status).toBe(202);
  });

  it.each([
    ["203.0.113.7", "203.0.113.7"],
    ["::ffff:203.0.113.7", "203.0.113.7"],
    ["2001:db8:0:1:aaaa::1", "2001:db8:0:1"],
    ["2001:0db8::1:0:0:9", "2001:db8:0:0"],
    ["::1", "0:0:0:0"],
  ])("counts %s as %s", (ip, network) => {
    expect(getNetwork(ip)).toBe(network);
  });
});
