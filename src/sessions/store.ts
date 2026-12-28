import { config } from "../config";
import { redis, subscribe } from "../lib/redis";
import { SessionEvent, WorkerInput } from "./messages";

const FINISHED_TTL_SECONDS = 300;

const key = (id: string, name: "events" | "input" | "alive") =>
  `session:${id}:${name}`;

// Pub/sub only says that something new was saved, so nothing depends on a
// message that can get lost
export const sessionStore = {
  async addEvent(id: string, event: SessionEvent): Promise<void> {
    const ttl =
      event.type === "exit"
        ? FINISHED_TTL_SECONDS
        : config.maxSessionSeconds + FINISHED_TTL_SECONDS;

    await redis
      .multi()
      .rpush(key(id, "events"), JSON.stringify(event))
      .expire(key(id, "events"), ttl)
      .publish(key(id, "events"), "new")
      .exec();
  },

  async readEvents(id: string, from: number): Promise<SessionEvent[]> {
    const events = await redis.lrange(key(id, "events"), from, -1);
    return events.map((event) => JSON.parse(event));
  },

  onEvent: (id: string, callback: () => void) =>
    subscribe(key(id, "events"), callback),

  async addInput(id: string, input: WorkerInput): Promise<void> {
    await redis
      .multi()
      .rpush(key(id, "input"), JSON.stringify(input))
      .expire(key(id, "input"), config.idleTimeoutSeconds)
      .publish(key(id, "input"), "new")
      .exec();
  },

  async takeInput(id: string): Promise<WorkerInput[]> {
    const replies = await redis
      .multi()
      .lrange(key(id, "input"), 0, -1)
      .del(key(id, "input"))
      .exec();
    const inputs = (replies?.[0]?.[1] ?? []) as string[];
    return inputs.map((input) => JSON.parse(input));
  },

  onInput: (id: string, callback: () => void) =>
    subscribe(key(id, "input"), callback),

  // Runs out by itself when the client is gone, even if the API crashed
  async keepAlive(id: string): Promise<void> {
    await redis.set(key(id, "alive"), "1", "EX", config.reconnectSeconds);
  },

  async isAlive(id: string): Promise<boolean> {
    return (await redis.exists(key(id, "alive"))) === 1;
  },
};
