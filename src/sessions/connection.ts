import { WebSocket } from "ws";
import { config } from "../config";
import { isRedisReady } from "../lib/redis";
import { logger } from "../logger";
import {
  ClientMessage,
  clientMessageSchema,
  ServerMessage,
  SessionError,
} from "./messages";
import { createSession, leaveLine } from "./queue";
import { sessionStore } from "./store";

type ResumeMessage = Extract<ClientMessage, { type: "resume" }>;

const FIRST_MESSAGE_MS = 10_000;
const MAX_MESSAGES_PER_SECOND = 100;

export const CloseCode = { done: 1000, refused: 1008, failed: 1011 } as const;

// One open browser tab
export class Connection {
  sessionId: string | null = null;
  isFinished = false;
  private isRefused = false;

  private nextEvent = 0;
  private hasStarted = false;
  private isReading = false;
  private hasNews = false;
  private lastPosition: number | null = null;
  private recentMessages = 0;
  private incoming: Promise<void> = Promise.resolve();
  private unsubscribe: (() => Promise<void>) | null = null;
  private readonly timers: NodeJS.Timeout[];

  constructor(
    private readonly socket: WebSocket,
    private readonly person: string,
  ) {
    const isNew = setTimeout(() => {
      if (!this.sessionId) socket.close(CloseCode.refused, "No session");
    }, FIRST_MESSAGE_MS);

    this.timers = [
      isNew,
      setInterval(() => (this.recentMessages = 0), 1000),
      setInterval(
        () => this.sessionId && this.keepAlive(this.sessionId),
        (config.reconnectSeconds * 1000) / 3,
      ),
    ];

    socket.on("message", (data) => this.receive(data.toString()));
    socket.on("error", () => socket.terminate());
    socket.on("close", () => {
      this.timers.forEach(clearTimeout);
      void this.unsubscribe?.().catch(() => {});
    });
  }

  send(message: ServerMessage) {
    if (this.socket.readyState === WebSocket.OPEN) {
      this.socket.send(JSON.stringify(message));
    }
  }

  sendPosition(position: number) {
    if (position === this.lastPosition || this.hasStarted) return;
    this.lastPosition = position;
    this.send({ type: "waiting", position });
  }

  // Sends everything that was saved since the last time
  async readEvents(): Promise<void> {
    this.hasNews = true;
    if (this.isReading || !this.sessionId) return;
    this.isReading = true;

    try {
      while (this.hasNews && !this.isFinished) {
        this.hasNews = false;

        for (const event of await sessionStore.readEvents(
          this.sessionId,
          this.nextEvent,
        )) {
          this.hasStarted = true;
          this.nextEvent += 1;
          this.send({ ...event, seq: this.nextEvent });

          if (event.type === "exit") {
            this.isFinished = true;
            this.socket.close(CloseCode.done);
            return;
          }
        }
      }
    } catch (err) {
      this.fail(err);
    } finally {
      this.isReading = false;
    }
  }

  // Waits for the messages that have already arrived
  settled = () => this.incoming;

  private receive(data: string) {
    if (this.isRefused) return;

    this.recentMessages += 1;
    if (this.recentMessages > MAX_MESSAGES_PER_SECOND) {
      this.isRefused = true;
      this.socket.close(CloseCode.refused, "Too many messages");
      return;
    }

    let message: ClientMessage;
    try {
      message = clientMessageSchema.parse(JSON.parse(data));
    } catch (err) {
      const issue = (err as { issues?: { message: string }[] }).issues?.[0];
      this.fail(
        new SessionError("INVALID_MESSAGE", issue?.message ?? "Invalid message"),
      );
      return;
    }

    // One after another, so what the user types stays in order
    this.incoming = this.incoming
      .then(() => (this.isRefused ? undefined : this.handle(message)))
      .catch((err) => this.fail(err));
  }

  private async handle(message: ClientMessage): Promise<void> {
    if (message.type === "start" || message.type === "resume") {
      if (this.sessionId) {
        throw new SessionError("INVALID_MESSAGE", "The session already started");
      }
      if (!(await isRedisReady())) {
        throw new SessionError(
          "INTERNAL_ERROR",
          "The server is not ready. Try again shortly.",
        );
      }
      const id =
        message.type === "start"
          ? await createSession(this.person, message)
          : await this.findSession(message);

      return this.open(id);
    }

    const id = this.sessionId;
    if (!id) throw new SessionError("INVALID_MESSAGE", "Start a session first");

    if (message.type === "stop" && !this.hasStarted && (await leaveLine(id))) {
      this.isFinished = true;
      this.socket.close(CloseCode.done);
      return;
    }
    if (this.hasStarted || message.type !== "input") {
      await sessionStore.addInput(id, message);
    }
  }

  private async findSession({ sessionId, from }: ResumeMessage) {
    // It is alive for a few seconds after the last connection closed
    const [isAlive, events] = await Promise.all([
      sessionStore.isAlive(sessionId),
      sessionStore.readEvents(sessionId, 0),
    ]);
    const hasEnded = events.at(-1)?.type === "exit";
    if (!isAlive && !hasEnded) {
      throw new SessionError("SESSION_NOT_FOUND", "This session has ended");
    }

    // The client can send any number, and the end is always sent again
    this.nextEvent = Math.min(from, events.length - (hasEnded ? 1 : 0));
    return sessionId;
  }

  private async open(id: string): Promise<void> {
    await sessionStore.keepAlive(id);
    this.unsubscribe = await sessionStore.onEvent(id, () => {
      void this.readEvents();
    });

    this.sessionId = id;
    this.send({ type: "created", sessionId: id });
    await this.readEvents();

    // The tab was closed while the session was being created
    if (this.socket.readyState !== WebSocket.OPEN) await this.unsubscribe();
  }

  private keepAlive(id: string) {
    if (this.socket.readyState !== WebSocket.OPEN || this.isFinished) return;
    sessionStore.keepAlive(id).catch((err) => {
      logger.warn("Could not keep a session alive", { error: err.message });
    });
  }

  private fail(err: unknown) {
    if (this.isRefused) return;
    this.isRefused = true;

    const error =
      err instanceof SessionError
        ? err
        : new SessionError("INTERNAL_ERROR", "Something went wrong");
    if (error !== err) {
      logger.error("Session connection failed", {}, err as Error);
    }

    this.send({ type: "error", code: error.code, message: error.message });
    this.socket.close(
      error === err ? CloseCode.refused : CloseCode.failed,
      error.code,
    );
  }
}
