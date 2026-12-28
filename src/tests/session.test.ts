import { sleep, startServer, TestServer } from "./testServer";

let server: TestServer;

beforeAll(async () => {
  server = await startServer({
    IDLE_TIMEOUT_SECONDS: "8",
    MAX_SESSION_SECONDS: "14",
  });
});

afterEach(() => server.stopAll(), 15_000);

afterAll(() => server.close());

const counter = `import time
for i in range(40):
    print("line", i)
    time.sleep(0.05)
input("end? ")`;

describe("Sessions", () => {
  it("continues after a page refresh with everything that was printed", async () => {
    const tab = await server.run({ code: counter });
    await tab.prints("line 10\r\n");
    tab.socket.terminate();
    await sleep(500);

    const refreshed = await server.resume(tab.sessionId);
    await refreshed.prints("end? ");
    const lines = Array.from({ length: 40 }, (_, i) => `line ${i}\r\n`);
    expect(refreshed.output).toBe(`${lines.join("")}end? `);

    refreshed.type("\r");
    expect((await refreshed.exit()).status).toBe("success");
  }, 40_000);

  it("continues after a lost connection without repeating anything", async () => {
    const tab = await server.run({ code: counter });
    await tab.prints("line 10\r\n");
    tab.socket.terminate();

    const last = tab.messages.findLast((message) => "seq" in message);
    const seq = last && "seq" in last ? last.seq : 0;
    const back = await server.resume(tab.sessionId, seq);
    await back.prints("end? ");

    const lines = Array.from({ length: 40 }, (_, i) => `line ${i}\r\n`);
    expect(tab.output + back.output).toBe(`${lines.join("")}end? `);
  }, 40_000);

  it("keeps a place in line during a page refresh", async () => {
    const running = [];
    for (let i = 0; i < 5; i++) {
      running.push(await server.run({ code: "input()" }));
    }
    const tab = await server.run({ code: "print('my turn')" });
    await tab.until(() => tab.position === 1, "a place in line");
    tab.socket.terminate();

    const refreshed = await server.resume(tab.sessionId);
    await refreshed.until(() => refreshed.position === 1, "the same place");
    running[0]?.send({ type: "stop" });
    await refreshed.prints("my turn");
  }, 60_000);

  it("stops when the user asks", async () => {
    const tab = await server.run({ code: "input()" });
    await tab.running();
    tab.send({ type: "stop" });
    expect(await tab.exit()).toMatchObject({ status: "stopped", code: "STOPPED" });
  }, 40_000);

  it("warns and then stops when nothing is typed", async () => {
    const tab = await server.run({ code: "while True:\n    input()" });
    await tab.until(() => !!tab.get("idle"), "a warning");

    tab.type("still here\r");
    await tab.until(() => !!tab.get("active"), "the warning to go away");

    expect(await tab.exit()).toMatchObject({ status: "stopped", code: "IDLE" });
  }, 40_000);

  it("stops at the longest time allowed, even while typing", async () => {
    const tab = await server.run({ code: "while True:\n    input()" });
    await tab.running();
    const typing = setInterval(() => tab.type("\r"), 1000);

    const exit = await tab.exit(30_000).finally(() => clearInterval(typing));
    expect(exit).toMatchObject({ status: "stopped", code: "SESSION_LIMIT" });
  }, 45_000);

  it("sends the result again, whatever position the client asks for", async () => {
    const tab = await server.run({ code: "print('hello')" });
    await tab.exit();

    const refreshed = await server.resume(tab.sessionId, 100_000);
    expect((await refreshed.exit(5000)).status).toBe("success");
  }, 40_000);

  it("doesn't let anyone join a session that has ended", async () => {
    const tab = await server.resume("3f0f8c0e-5d0b-4b6e-9a53-0d6b1b0a5c11");
    expect(await tab.error()).toBe("SESSION_NOT_FOUND");
  });
});
