import { runJob } from "./apiClient";
import { closeRedis, flushRedis } from "./redisClient";
import { collectStreamPackets } from "./streamClient";
import { waitForJob } from "./waitForJob";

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

  it("replays the output of a failed run without changing it", async () => {
    const job = await runJob({
      language: "python",
      code: "import sys\nprint('a\\n\\nb')\nsys.exit(1)",
    });
    await waitForJob(job.jobId);

    const packets = await collectStreamPackets(job.jobId);
    const output = packets.filter((packet) => packet.type !== "status");

    expect(output).toEqual(
      ["a\n", "\n", "b\n"].map((text) => ({
        type: "stdout",
        text,
        jobId: job.jobId,
      })),
    );
  }, 30000);

  it("limits live output and keeps long text readable", async () => {
    const job = await runJob({
      language: "python",
      code: "for i in range(10):\n    print('नेपाल' * 6000, flush=True)",
    });
    const packets = await collectStreamPackets(job.jobId);
    const output = packets
      .map((packet) => (packet.type === "status" ? "" : packet.text))
      .join("");

    expect(output).toContain("[Log truncated for size...]");
    expect(output.length).toBeLessThan(200_000);
    expect(output).not.toContain("\uFFFD");
  }, 30000);
});
