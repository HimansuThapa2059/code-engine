import express from "express";
import { AddressInfo } from "node:net";
import { adminAuth } from "../middlewares/adminAuth";
import { getNetwork } from "../utils/network";
import { startServer, Tab, TestServer } from "./testServer";

let server: TestServer;

beforeAll(async () => {
  server = await startServer();
});

afterEach(() => server.stopAll(), 15_000);

afterAll(() => server.close());

const start = {
  type: "start",
  language: "python",
  code: "input()",
  cols: 80,
  rows: 24,
};

const connect = (path: string, origin?: string) => {
  const tab = new Tab(server.url.replace("http", "ws") + path, {
    headers: origin ? { Origin: origin } : {},
  });
  return new Promise<number | "open">((resolve) => {
    tab.socket.on("open", () => {
      tab.socket.terminate();
      resolve("open");
    });
    tab.socket.on("unexpected-response", (_req, res) => {
      resolve(res.statusCode ?? 0);
      res.destroy();
    });
  });
};

describe("Security", () => {
  it("only accepts connections from allowed websites", async () => {
    expect(await connect("/sessions", "http://localhost:5173")).toBe("open");
    expect(await connect("/sessions", "https://evil.example")).toBe(403);
    expect(await connect("/sessions", "null")).toBe(403);
    expect(await connect("/other")).toBe(404);

    const res = await fetch(`${server.url}/capacity`, {
      headers: { Origin: "https://evil.example" },
    });
    expect(res.headers.get("access-control-allow-origin")).toBeNull();
  });

  it.each([
    ["an unknown language", { ...start, language: "ruby" }],
    ["a built-in property as language", { ...start, language: "constructor" }],
    ["empty code", { ...start, code: "  " }],
    ["long code", { ...start, code: "x".repeat(10_001) }],
    ["unknown fields", { ...start, person: "someone" }],
    ["a huge terminal", { ...start, cols: 100_000 }],
    ["an unknown type", { type: "admin" }],
    ["input without a session", { type: "input", data: "x" }],
    ["a session ID that is not an ID", { type: "resume", sessionId: "*", from: 0 }],
  ])("refuses %s", async (_name, message) => {
    const tab = await server.openTab({ person: server.newPerson() });
    tab.send(message);
    expect(await tab.error()).toBe("INVALID_MESSAGE");
    await tab.closed();
    expect(tab.closeCode).toBe(1008);
  });

  it("refuses text that is not JSON, and messages that are too big", async () => {
    const tab = await server.openTab({ person: server.newPerson() });
    tab.socket.send("hello");
    expect(await tab.error()).toBe("INVALID_MESSAGE");

    const big = await server.openTab({ person: server.newPerson() });
    big.type("x".repeat(100_000));
    await big.closed();
    expect(big.closeCode).toBe(1009);
  });

  it("closes a connection that sends too many messages", async () => {
    const tab = await server.run({ code: "input()" });
    await tab.running();
    for (let i = 0; i < 200; i++) tab.type("x");
    await tab.closed();
    expect(tab.closeCode).toBe(1008);
  }, 40_000);

  it("limits how many connections one person can open", async () => {
    const person = server.newPerson();
    for (let i = 0; i < 20; i++) await server.openTab({ person });

    const extra = new Tab(`${server.url.replace("http", "ws")}/sessions`, { person });
    await extra.closed();
    expect(extra.messages).toEqual([]);
  });

  it("closes the dashboard without the right password", async () => {
    const app = express();
    app.use(adminAuth("admin", "secret"), (_req, res) => {
      res.send("dashboard");
    });
    const admin = app.listen(0);
    const { port } = admin.address() as AddressInfo;

    const statusFor = async (credentials: string) =>
      (
        await fetch(`http://localhost:${port}`, {
          headers: { authorization: `Basic ${btoa(credentials)}` },
        })
      ).status;

    try {
      expect(await statusFor("admin:wrong")).toBe(401);
      expect(await statusFor("other:secret")).toBe(401);
      expect(await statusFor("admin:secret")).toBe(200);
    } finally {
      admin.close();
    }
  });

  it.each([
    ["::ffff:203.0.113.7", "203.0.113.7"],
    ["2001:db8:0:1:aaaa::1", "2001:db8:0:1"],
    ["::1", "0:0:0:0"],
  ])("counts %s as %s", (address, network) => {
    expect(getNetwork(address)).toBe(network);
  });
});
