import { startServer, Tab, TestServer } from "./testServer";

let server: TestServer;

beforeAll(async () => {
  server = await startServer({
    MAX_WAITING: "2",
    MAX_STARTS_PER_MINUTE: "6",
  });
});

afterEach(() => server.stopAll(), 15_000);

afterAll(() => server.close());

const waitForInput = { code: "print('ready')\ninput()" };

async function getCapacity() {
  const res = await fetch(`${server.url}/capacity`);
  return ((await res.json()) as {
    data: { running: number; maxRunning: number; waiting: number };
  }).data;
}

async function fillPlaces(): Promise<Tab[]> {
  const { maxRunning } = await getCapacity();
  const tabs = [];
  for (let i = 0; i < maxRunning; i++) tabs.push(await server.run(waitForInput));
  await Promise.all(tabs.map((tab) => tab.prints("ready")));
  return tabs;
}

const place = (tab: Tab, position: number) =>
  tab.until(() => tab.position === position, `place ${position}`);

describe("Places", () => {
  it("lets people wait in line, and refuses when the line is full", async () => {
    const running = await fillPlaces();

    const first = await server.run(waitForInput);
    await place(first, 1);
    const second = await server.run(waitForInput);
    await place(second, 2);
    expect(await getCapacity()).toMatchObject({
      running: running.length,
      maxRunning: running.length,
      waiting: 2,
      maxWaiting: 2,
    });

    const refused = await server.run(waitForInput);
    expect(await refused.error()).toBe("SERVER_BUSY");

    // Someone leaves the line, and someone finishes
    first.send({ type: "stop" });
    await place(second, 1);
    running[0]?.type("\r");
    await second.prints("ready");
  }, 60_000);

  it("removes people who close the page while they wait", async () => {
    await fillPlaces();
    const first = await server.run(waitForInput);
    await place(first, 1);
    const second = await server.run(waitForInput);
    await place(second, 2);

    first.socket.terminate();
    await place(second, 1);
    expect((await getCapacity()).waiting).toBe(1);
  }, 60_000);

  it("frees the place of someone who closes the page while running", async () => {
    const [first] = await fillPlaces();
    const waiting = await server.run(waitForInput);
    await place(waiting, 1);

    first?.socket.terminate();
    await waiting.prints("ready");
  }, 60_000);

  it("limits how many programs one person can have", async () => {
    const person = server.newPerson();
    const tabs = [
      await server.run(waitForInput, person),
      await server.run(waitForInput, person),
    ];
    await Promise.all(tabs.map((tab) => tab.running()));

    const third = await server.run(waitForInput, person);
    expect(await third.error()).toBe("TOO_MANY_SESSIONS");

    const other = await server.run(waitForInput);
    await other.running();

    tabs[0]?.type("\r");
    await tabs[0]?.exit();
    const again = await server.run(waitForInput, person);
    await again.running();
  }, 60_000);

  it("limits how often one person can start", async () => {
    const person = server.newPerson();
    for (let i = 0; i < 6; i++) {
      const tab = await server.run({ code: "pass" }, person);
      await tab.exit();
    }
    const tab = await server.run({ code: "pass" }, person);
    expect(await tab.error()).toBe("TOO_MANY_REQUESTS");
  }, 60_000);

  it("tells the user when a worker crashes", async () => {
    const tab = await server.run({ code: "input()" });
    await tab.running();

    // A crashed worker no longer renews its lock
    const { redis }: typeof import("../lib/redis") = require("../lib/redis");
    await redis.del(`bull:sessions:${tab.sessionId}:lock`);
    expect(await tab.exit(30_000)).toMatchObject({
      status: "error",
      code: "SESSION_LOST",
    });
  }, 45_000);
});
