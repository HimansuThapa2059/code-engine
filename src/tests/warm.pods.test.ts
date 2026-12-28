import { execFileSync } from "node:child_process";
import { runJob } from "./apiClient";
import { closeQueue, queueJobs } from "./queueJobs";
import { closeRedis, flushRedis } from "./redisClient";
import { waitForJob } from "./waitForJob";

const run = async (code: string) => {
  const job = await runJob({ language: "python", code });
  return waitForJob(job.jobId);
};

function countReadyPods(): number {
  const phases = execFileSync("kubectl", [
    "get",
    "pods",
    "--namespace=code-engine",
    "--selector=app=code-runner",
    '--output=jsonpath={range .items[?(@.status.phase=="Running")]}{.metadata.name}{"\\n"}{end}',
  ]).toString();
  return phases.split("\n").filter((name) => name.startsWith("runner-python-"))
    .length;
}

async function waitForReadyPod() {
  for (let i = 0; i < 60; i++) {
    if (countReadyPods() > 0) return;
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error("No pod was waiting for code");
}

beforeEach(async () => {
  await flushRedis();
});

afterAll(async () => {
  await closeQueue();
  await closeRedis();
});

describe("Warm pods", () => {
  it("uses a new pod for every run", async () => {
    const code = (run: number) =>
      [
        "import os, socket",
        "print(os.path.exists('/tmp/used'), socket.gethostname())",
        `open('/tmp/used', 'w').write('${run}')`,
      ].join("\n");

    const jobIds = await queueJobs("python", [1, 2, 3, 4].map(code));
    const results = await Promise.all(jobIds.map((id) => waitForJob(id)));
    const lines = results.map(({ result }) => result.trim().split(" "));

    expect(lines.map(([used]) => used)).toEqual(Array(4).fill("False"));
    expect(new Set(lines.map(([, pod]) => pod)).size).toBe(4);
  }, 45000);

  it("starts the code without waiting for a new pod", async () => {
    await waitForReadyPod();

    const start = Date.now();
    const result = await run("print('fast')");

    expect(result.result).toBe("fast\n");
    expect(Date.now() - start).toBeLessThan(3500);
  }, 45000);

  it("finishes when the program leaves a process behind", async () => {
    const result = await run(
      [
        "import subprocess",
        "subprocess.Popen(['sleep', '60'], start_new_session=True)",
        "print('done')",
      ].join("\n"),
    );
    expect(result.status).toBe("success");
    expect(result.result).toBe("done\n");
  }, 30000);
});
