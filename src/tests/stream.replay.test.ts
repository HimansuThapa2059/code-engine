import { runJob } from "./apiClient";
import { closeRedis, flushRedis } from "./redisClient";
import { collectStreamPackets } from "./streamClient";

beforeEach(async () => {
  await flushRedis();
});

afterAll(async () => {
  await closeRedis();
});

describe("Stream replay", () => {
  it("replays prior logs after reconnect and continues streaming live output", async () => {
    const payload = {
      language: "javascript",
      code: [
        "let i = 0;",
        "const timer = setInterval(() => {",
        "  i += 1;",
        "  console.log(`replay tick ${i}`);",
        "  if (i === 4) clearInterval(timer);",
        "}, 1000);",
      ].join("\n"),
    };

    const job = await runJob(payload);

    const firstConnection = await collectStreamPackets(job.jobId, {
      stopAfterStdout: 2,
      timeoutMs: 8000,
    });

    expect(
      firstConnection.filter((packet) => packet.type === "stdout").length,
    ).toBeGreaterThanOrEqual(2);

    const secondConnection = await collectStreamPackets(job.jobId, {
      timeoutMs: 10000,
    });

    const stdoutLines = secondConnection.flatMap((packet) =>
      packet.type === "stdout" ? [packet.text] : [],
    );

    expect(stdoutLines).toEqual(
      expect.arrayContaining(["replay tick 1\n", "replay tick 2\n"]),
    );
    expect(stdoutLines).toContain("replay tick 4\n");
    expect(secondConnection.at(-1)).toMatchObject({
      type: "status",
      status: "success",
      jobId: job.jobId,
    });
  }, 20000);
});
