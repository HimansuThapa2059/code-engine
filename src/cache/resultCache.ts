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

const listeners = new Map<string, Set<(msg: string) => void>>();

sub.on("message", (channel: string, message: string) => {
  listeners.get(channel)?.forEach((callback) => callback(message));
});

export const isRedisReady = (): Promise<boolean> =>
  Promise.race([
    redis.ping().then(
      () => true,
      () => false,
    ),
    new Promise<boolean>((resolve) => setTimeout(resolve, 500, false)),
  ]);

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
      result: logs ?? data.result,
      error: data.error,
      exitCode: data.exitCode,
    };
  },

  async set(hash: string, value: CachedResult, ttl: number): Promise<void> {
    await redis.set(`hash:${hash}`, JSON.stringify(value), "EX", ttl);
  },

  async del(hash: string): Promise<void> {
    await redis.del(`hash:${hash}`, `logs:${hash}`);
  },

  async clearLog(hash: string): Promise<void> {
    await redis.del(`logs:${hash}`);
  },

  async publish(hash: string, packet: StreamPacket): Promise<void> {
    await pub.publish(`hash:${hash}`, JSON.stringify(packet));
  },

  async subscribe(
    hash: string,
    callback: (msg: string) => void,
  ): Promise<() => void> {
    const channel = `hash:${hash}`;

    const callbacks = listeners.get(channel) ?? new Set();

    callbacks.add(callback);
    listeners.set(channel, callbacks);
    await sub.subscribe(channel);

    return async () => {
      // Clients can leave twice: when the job ends and when they disconnect
      if (!callbacks.delete(callback) || callbacks.size > 0) return;

      listeners.delete(channel);
      await sub.unsubscribe(channel);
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
