import Redis from "ioredis";
import { CachedResult } from "../types/types";
import { config } from "../config";
import { StreamPacket } from "../types/api";

const createRedisClient = () =>
  new Redis({
    host: config.redisHost,
    port: config.redisPort,
    db: config.redisDB,
    maxRetriesPerRequest: null,
    ...(config.redisPassword && { password: config.redisPassword }),
  });

export const redis = createRedisClient();
const pub = createRedisClient();
const sub = createRedisClient();

export const resultCache = {
  async get(hash: string): Promise<CachedResult | null> {
    const [statusData, logs] = await Promise.all([
      redis.get(`hash:${hash}`),
      redis.get(`logs:${hash}`),
    ]);

    if (!statusData) return null;

    const data = JSON.parse(statusData) as CachedResult;

    return {
      status: data.status,
      result: logs ?? data.result ?? "",
      error: data.error ?? "",
    };
  },

  async set(hash: string, value: CachedResult, ttl: number): Promise<void> {
    const payload = {
      ...value,
      result: value.result ?? "",
      error: value.error ?? "",
    };
    await redis.set(`hash:${hash}`, JSON.stringify(payload), "EX", ttl);
  },

  async del(hash: string): Promise<void> {
    await redis.del(`hash:${hash}`, `logs:${hash}`);
  },

  async publish(hash: string, packet: StreamPacket): Promise<void> {
    await pub.publish(`hash:${hash}`, JSON.stringify(packet));
  },

  async subscribe(
    hash: string,
    callback: (msg: string) => void,
  ): Promise<() => void> {
    const channel = `hash:${hash}`;

    const handler = (ch: string, message: string) => {
      if (ch === channel) callback(message);
    };

    await sub.subscribe(channel);
    sub.on("message", handler);

    return async () => {
      sub.removeListener("message", handler);

      // Only unsubscribe from the Redis channel if no local listeners remain
      if (sub.listenerCount("message") === 0) {
        await sub.unsubscribe(channel);
      }
    };
  },

  async appendLog(hash: string, text: string): Promise<void> {
    if (!text) return;
    const key = `logs:${hash}`;

    await redis
      .pipeline()
      .append(key, text)
      .expire(key, config.cacheTTLSeconds)
      .exec();
  },
} as const;
