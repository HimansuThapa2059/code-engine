import { runJob } from "./apiClient";
import { closeRedis, flushRedis, redis } from "./redisClient";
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
      [1, 2, 3, 4].map((tick) => `replay tick ${tick}\n`),
    );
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

  it("sends every line once, whenever a client joins", async () => {
    const job = await runJob({
      language: "javascript",
      code: [
        "let i = 0;",
        "const timer = setInterval(() => {",
        "  console.log(`line ${i++}`);",
        "  if (i === 100) clearInterval(timer);",
        "}, 30);",
      ].join("\n"),
    });
    const expected = Array.from({ length: 100 }, (_, i) => `line ${i}\n`);

    await collectStreamPackets(job.jobId, { stopAfterStdout: 1 });

    const clients = await Promise.all(
      Array.from({ length: 30 }, async (_, i) => {
        await new Promise((resolve) => setTimeout(resolve, i * 100));
        return collectStreamPackets(job.jobId);
      }),
    );

    for (const packets of clients) {
      const lines = packets
        .map((packet) => (packet.type === "status" ? "" : packet.text))
        .join("");
      expect(lines).toBe(expected.join(""));
      expect(packets.at(-1)).toMatchObject({ status: "success" });
    }
  }, 40000);

  it("finishes even if the message about the result is lost", async () => {
    const save = (status: string, result: string) =>
      redis.set(
        "hash:lost-message",
        JSON.stringify({ status, result, error: null, exitCode: 0 }),
      );

    await save("queued", "");
    const stream = collectStreamPackets("lost-message", { timeoutMs: 8000 });
    await new Promise((resolve) => setTimeout(resolve, 500));
    await save("success", "done\n");

    const packets = await stream;
    expect(packets.slice(-2)).toMatchObject([
      { type: "stdout", text: "done\n" },
      { type: "status", status: "success" },
    ]);
  }, 12000);
});
