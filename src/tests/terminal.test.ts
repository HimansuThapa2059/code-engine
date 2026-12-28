import { startServer, TestServer } from "./testServer";

let server: TestServer;

beforeAll(async () => {
  server = await startServer();
});

afterEach(() => server.stopAll(), 15_000);

afterAll(() => server.close());

const echo = `while True:
    line = input("> ")
    if line == "exit":
        break
    print("got", line)`;

describe("Terminal", () => {
  it("keeps a conversation going", async () => {
    const tab = await server.run({ code: echo });

    for (const text of ["one", "नेपाल 🎉", "three"]) {
      await tab.prints("> ");
      tab.type(`${text}\r`);
      await tab.prints(`got ${text}\r\n`);
    }
    tab.type("exit\r");
    expect((await tab.exit()).status).toBe("success");
  }, 40_000);

  it("keeps everything that is typed in order", async () => {
    const tab = await server.run({
      code: `for i in range(300):
    line = input()
    if line != f"line {i}":
        print("WRONG", i, line)
print("all read")`,
    });
    await tab.running();

    for (let i = 0; i < 300; i += 5) {
      const lines = [0, 1, 2, 3, 4].map((j) => `line ${i + j}\r`);
      tab.type(lines.join(""));
    }
    await tab.exit();
    expect(tab.output).toContain("all read");
    expect(tab.output).not.toContain("WRONG");
  }, 40_000);

  it("knows the size of the terminal", async () => {
    const tab = await server.run({
      code: `import os
print(os.get_terminal_size())
input()
print(os.get_terminal_size())`,
    });
    await tab.prints("columns=80, lines=24");

    tab.send({ type: "resize", cols: 100, rows: 40 });
    tab.type("\r");
    await tab.prints("columns=100, lines=40");
  }, 40_000);

  it("stops the program with Ctrl+C", async () => {
    const tab = await server.run({
      language: "javascript",
      code: "console.log('started'); setInterval(() => {}, 1000);",
    });
    await tab.prints("started");
    tab.type("\x03");

    expect(await tab.exit()).toMatchObject({ status: "error", exitCode: 130 });
  }, 40_000);

  it("ends the input with Ctrl+D", async () => {
    const tab = await server.run({
      code: "import sys\nprint('ready')\nprint('read', len(sys.stdin.read()))",
    });
    await tab.prints("ready");
    tab.type("abc\r");
    tab.type("\x04");

    expect((await tab.exit()).status).toBe("success");
    expect(tab.output).toContain("read 4");
  }, 40_000);

  it("finishes when the program leaves a process behind", async () => {
    const tab = await server.run({
      code: `import subprocess
subprocess.Popen(["sleep", "60"], start_new_session=True)
print("done")`,
    });
    expect(await tab.exit(15_000)).toMatchObject({ status: "success" });
  }, 40_000);
});
