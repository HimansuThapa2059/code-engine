import { runJob } from "./apiClient";
import { closeRedis, flushRedis } from "./redisClient";
import { waitForJob } from "./waitForJob";

beforeEach(async () => {
  await flushRedis();
});

afterAll(async () => {
  await closeRedis();
});

describe("Runner limits", () => {
  it("reports out of memory instead of timeout", async () => {
    const job = await runJob({
      language: "python",
      code: "x = []\nwhile True:\n    x.append(bytearray(10**7))",
    });
    const result = await waitForJob(job.jobId, 25000);

    expect(result.status).toBe("error");
    expect(result.error).toBe("Memory limit exceeded");
  }, 30000);

  it("blocks network access from user code", async () => {
    const job = await runJob({
      language: "javascript",
      code: [
        "const net = require('net');",
        "const socket = net.connect(443, '10.96.0.1');",
        "socket.setTimeout(3000);",
        "socket.on('connect', () => { console.log('connected'); process.exit(); });",
        "socket.on('timeout', () => { console.log('blocked'); process.exit(); });",
        "socket.on('error', () => { console.log('blocked'); process.exit(); });",
      ].join("\n"),
    });
    const result = await waitForJob(job.jobId, 25000);

    expect(result.status).toBe("success");
    expect(result.result).toContain("blocked");
  }, 30000);
});
