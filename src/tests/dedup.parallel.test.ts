import { execFileSync } from "node:child_process";
import { runJob } from "./apiClient";
import { closeRedis, flushRedis } from "./redisClient";
import { waitForJob } from "./waitForJob";

beforeEach(async () => {
  await flushRedis();
});

afterAll(async () => {
  await closeRedis();
});

describe("Parallel deduplication", () => {
  it("deduplicates identical code under concurrency", async () => {
    const payload = { language: "javascript", code: "console.log('x')" };

    const jobs = await Promise.all(
      Array.from({ length: 10 }, () => runJob(payload))
    );
    const results = await Promise.all(jobs.map((j) => waitForJob(j.jobId)));

    expect(new Set(jobs.map((j) => j.jobId)).size).toBe(1);
    expect(new Set(results.map((r) => r.jobId)).size).toBe(1);
    expect(results[0].status).toBe("success");
    expect(results[0].result).toContain("x");

    const jobIds = await Promise.all(
      jobs.map((j) => waitForJob(j.jobId).then((r) => r.jobId))
    );

    expect(new Set(jobIds).size).toBe(1);
  });

  it("starts only one pod", async () => {
    const payload = {
      language: "javascript",
      code: "setTimeout(() => console.log('once'), 3000)",
    };
    const jobs = await Promise.all(
      Array.from({ length: 10 }, () => runJob(payload)),
    );
    const { jobId } = jobs[0];

    const pods = new Set<string>();
    const countPods = setInterval(() => {
      execFileSync("kubectl", [
        "get",
        "pods",
        "--namespace=code-engine",
        `--selector=job=${jobId.slice(0, 63)}`,
        "--output=name",
      ])
        .toString()
        .split("\n")
        .filter(Boolean)
        .forEach((pod) => pods.add(pod));
    }, 500);

    const result = await waitForJob(jobId).finally(() =>
      clearInterval(countPods),
    );
    expect(result.result).toBe("once\n");
    expect(pods.size).toBe(1);
  }, 45000);
});
