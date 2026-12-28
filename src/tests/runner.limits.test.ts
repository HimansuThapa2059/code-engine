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
    expect(result.error.code).toBe("OUT_OF_MEMORY");
  }, 30000);

  it("reports out of memory for java", async () => {
    const job = await runJob({
      language: "java",
      code: [
        "import java.util.*;",
        "public class Main {",
        "  public static void main(String[] args) {",
        "    List<byte[]> list = new ArrayList<>();",
        "    while (true) list.add(new byte[10_000_000]);",
        "  }",
        "}",
      ].join("\n"),
    });
    const result = await waitForJob(job.jobId, 25000);

    expect(result.status).toBe("error");
    expect(result.error.code).toBe("OUT_OF_MEMORY");
  }, 30000);

  it.each([124, 137, 143])("keeps exit code %i from user code", async (code) => {
    const job = await runJob({
      language: "python",
      code: `import sys\nsys.exit(${code})`,
    });
    const result = await waitForJob(job.jobId, 25000);

    expect(result.exitCode).toBe(code);
    expect(result.error.code).toBe("RUNTIME_ERROR");
  }, 30000);

  it("stops code that ignores the stop signal", async () => {
    const job = await runJob({
      language: "python",
      code: [
        "import signal, time",
        "signal.signal(signal.SIGTERM, signal.SIG_IGN)",
        "for i in range(20):",
        "    print(i)",
        "    time.sleep(1)",
      ].join("\n"),
    });
    const result = await waitForJob(job.jobId, 25000);

    expect(result.status).toBe("timeout");
    expect(result.result).not.toContain("12");
  }, 30000);

  it("limits how much a program can write to disk", async () => {
    const job = await runJob({
      language: "go",
      code: [
        "package main",
        'import ("fmt"; "os")',
        "func main() {",
        '  file, _ := os.Create("/tmp/big")',
        "  for i := 0; i < 200; i++ {",
        "    if _, err := file.Write(make([]byte, 1<<20)); err != nil {",
        '      fmt.Println("disk full")',
        "      return",
        "    }",
        "  }",
        '  fmt.Println("no limit")',
        "}",
      ].join("\n"),
    });
    const result = await waitForJob(job.jobId);
    expect(result.result).toBe("disk full\n");
  }, 45000);

  it("filters system calls", async () => {
    const job = await runJob({
      language: "python",
      code: "print(open('/proc/self/status').read())",
    });
    const result = await waitForJob(job.jobId, 25000);

    expect(result.result).toMatch(/Seccomp:\s+2/);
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

  it("blocks the network from the first moment", async () => {
    const jobs = await Promise.all(
      [1, 2, 3, 4].map((run) =>
        runJob({
          language: "python",
          code: [
            `# ${run}`,
            "import socket, time",
            "end = time.time() + 4",
            "connected = 0",
            "while time.time() < end:",
            "    try:",
            "        socket.create_connection(('10.96.0.1', 443), 0.2).close()",
            "        connected += 1",
            "    except OSError:",
            "        pass",
            "print('connected', connected)",
          ].join("\n"),
        }),
      ),
    );

    for (const job of jobs) {
      const result = await waitForJob(job.jobId, 40000);
      expect(result.result).toBe("connected 0\n");
    }
  }, 60000);
});
