import { AddressInfo } from "node:net";
import { WebSocket } from "ws";
import type {
  ClientMessage,
  ExitEvent,
  ServerMessage,
} from "../sessions/messages";

type Program = { language?: string; code: string };
type Options = { person?: string; headers?: Record<string, string> };

export const sleep = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

// One browser tab
export class Tab {
  readonly messages: ServerMessage[] = [];
  readonly socket: WebSocket;
  closeCode: number | null = null;
  private readonly waiting = new Set<() => void>();

  constructor(url: string, { person, headers }: Options) {
    this.socket = new WebSocket(url, {
      headers: { ...(person && { "X-Forwarded-For": person }), ...headers },
    });
    const check = () => this.waiting.forEach((isDone) => isDone());
    this.socket.on("open", check);
    this.socket.on("message", (data) => {
      this.messages.push(JSON.parse(data.toString()));
      check();
    });
    this.socket.on("error", () => {});
    this.socket.on("close", (code) => {
      this.closeCode = code;
      check();
    });
  }

  get output(): string {
    return this.messages
      .map((message) => (message.type === "output" ? message.data : ""))
      .join("");
  }

  get sessionId(): string {
    return this.get("created")?.sessionId ?? "";
  }

  get position(): number | undefined {
    return this.messages.findLast((message) => message.type === "waiting")
      ?.position;
  }

  get<T extends ServerMessage["type"]>(type: T) {
    return this.messages.find(
      (message): message is Extract<ServerMessage, { type: T }> =>
        message.type === type,
    );
  }

  async until(isDone: () => boolean, what: string, timeoutMs = 25_000) {
    await new Promise<void>((resolve, reject) => {
      const finish = (action: () => void) => {
        clearTimeout(timer);
        this.waiting.delete(check);
        action();
      };
      const check = () => {
        if (isDone()) finish(resolve);
      };
      const timer = setTimeout(
        () =>
          finish(() =>
            reject(
              new Error(
                `Waited too long for ${what}. Got: ${JSON.stringify(this.messages).slice(-600)}`,
              ),
            ),
          ),
        timeoutMs,
      );
      this.waiting.add(check);
      check();
    });
  }

  opened = () =>
    this.until(() => this.socket.readyState === WebSocket.OPEN, "a connection");
  closed = (timeoutMs?: number) =>
    this.until(() => this.closeCode !== null, "the connection to close", timeoutMs);
  running = () => this.until(() => !!this.get("running"), "the program to run");
  prints = (text: string) =>
    this.until(() => this.output.includes(text), JSON.stringify(text));

  async exit(timeoutMs?: number): Promise<ExitEvent> {
    await this.until(() => !!this.get("exit"), "the program to end", timeoutMs);
    return this.get("exit") as ExitEvent;
  }

  async error() {
    await this.until(() => !!this.get("error"), "an error");
    return this.get("error")?.code;
  }

  send(message: ClientMessage | object) {
    this.socket.send(JSON.stringify(message));
  }

  type(data: string) {
    this.send({ type: "input", data });
  }
}

let lastPerson = 0;

export async function startServer(settings: Record<string, string> = {}) {
  Object.assign(process.env, {
    TRUST_PROXY: "true",
    RECONNECT_SECONDS: "3",
    LOG_LEVEL: "ERROR",
    ...settings,
  });
  // Loaded here, so it reads the settings above
  const { createServer }: typeof import("../server") = require("../server");
  const { server, close } = createServer();
  await new Promise<void>((resolve) => server.listen(0, resolve));

  const { port } = server.address() as AddressInfo;
  const tabs = new Set<Tab>();

  const newPerson = () => `10.1.${process.pid % 250}.${++lastPerson}`;

  const openTab = async (options: Options = {}): Promise<Tab> => {
    const tab = new Tab(`ws://localhost:${port}/sessions`, options);
    tabs.add(tab);
    await tab.opened();
    return tab;
  };

  return {
    url: `http://localhost:${port}`,
    newPerson,
    openTab,

    async run({ language = "python", code }: Program, person = newPerson()) {
      const tab = await openTab({ person });
      tab.send({ type: "start", language, code, cols: 80, rows: 24 });
      return tab;
    },

    async resume(sessionId: string, from = 0) {
      const tab = await openTab({ person: newPerson() });
      tab.send({ type: "resume", sessionId, from });
      return tab;
    },

    // Frees the places, so the next test doesn't have to wait for them
    async stopAll() {
      await Promise.all(
        [...tabs].map(async (tab) => {
          if (tab.socket.readyState === WebSocket.OPEN) tab.send({ type: "stop" });
          await tab.closed(10_000).catch(() => tab.socket.terminate());
        }),
      );
      tabs.clear();
    },

    close,
  };
}

export type TestServer = Awaited<ReturnType<typeof startServer>>;
