import { startServer, TestServer } from "./testServer";

let server: TestServer;

beforeAll(async () => {
  server = await startServer();
});

afterEach(() => server.stopAll(), 15_000);

afterAll(() => server.close());

describe("Limits of a program", () => {
  it("stops a program that keeps the processor busy", async () => {
    const tab = await server.run({ language: "go", code: "package main\nfunc main() { for {} }" });
    expect(await tab.exit(45_000)).toMatchObject({
      status: "error",
      code: "TIMEOUT",
    });
  }, 60_000);

  it("reports out of memory", async () => {
    const tab = await server.run({
      code: "x = []\nwhile True:\n    x.append(bytearray(10**7))",
    });
    expect((await tab.exit()).code).toBe("OUT_OF_MEMORY");
  }, 40_000);

  it("reports out of memory for java", async () => {
    const tab = await server.run({
      language: "java",
      code: `import java.util.*;
public class Main {
  public static void main(String[] args) {
    List<byte[]> list = new ArrayList<>();
    while (true) list.add(new byte[10_000_000]);
  }
}`,
    });
    expect((await tab.exit()).code).toBe("OUT_OF_MEMORY");
  }, 40_000);

  it("stops a program that prints too much", async () => {
    const tab = await server.run({ code: "while True:\n    print('x' * 1000)" });
    expect((await tab.exit()).code).toBe("OUTPUT_LIMIT");
    expect(tab.output.length).toBeLessThanOrEqual(1024 * 1024);
  }, 40_000);

  it("shows compile errors", async () => {
    const tab = await server.run({ language: "cpp", code: "int main() { oops }" });
    expect(await tab.exit()).toMatchObject({ code: "RUNTIME_ERROR", exitCode: 1 });
    expect(tab.output).toContain("oops");
  }, 40_000);

  it.each([124, 137, 143])("keeps exit code %i of the program", async (code) => {
    const tab = await server.run({ code: `import sys\nsys.exit(${code})` });
    expect(await tab.exit()).toMatchObject({
      code: "RUNTIME_ERROR",
      exitCode: code,
    });
  }, 40_000);

  it("uses a new, locked down pod for every program", async () => {
    const code = `import os, socket
print("used before:", os.path.exists("/tmp/used"))
open("/tmp/used", "w").close()
print("user:", os.getuid())
print([line.strip() for line in open("/proc/self/status") if line.startswith(("Seccomp:", "CapEff:", "NoNewPrivs:"))])
try:
    socket.create_connection(("10.96.0.1", 443), 2)
    print("network: open")
except OSError:
    print("network: blocked")
try:
    open("/etc/test", "w")
    print("system: writable")
except OSError:
    print("system: read-only")
print("token:", os.path.exists("/var/run/secrets/kubernetes.io"))
print("secrets:", [name for name in os.environ if "REDIS" in name or "PASSWORD" in name])
try:
    with open("/tmp/big", "wb", 0) as file:
        for _ in range(100):
            file.write(bytes(1024 * 1024))
    print("disk: no limit")
except OSError:
    print("disk: limited")
print(os.environ["HOSTNAME"])`;

    const tabs = [await server.run({ code }), await server.run({ code })];
    await Promise.all(tabs.map((tab) => tab.exit()));

    for (const { output } of tabs) {
      expect(output).toContain("used before: False");
      expect(output).toContain("user: 1000");
      expect(output).toMatch(/CapEff:\\t0+'/);
      expect(output).toContain("NoNewPrivs:\\t1");
      expect(output).toContain("Seccomp:\\t2");
      expect(output).toContain("network: blocked");
      expect(output).toContain("system: read-only");
      expect(output).toContain("token: False");
      expect(output).toContain("secrets: []");
      expect(output).toContain("disk: limited");
    }
    const pods = tabs.map((tab) => tab.output.trim().split("\n").at(-1));
    expect(new Set(pods).size).toBe(2);
  }, 45_000);
});
