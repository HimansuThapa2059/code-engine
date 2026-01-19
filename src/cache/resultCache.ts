import Redis from "ioredis";
import { CachedResult } from "../types/types";
import { config } from "../config";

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
  async set(hash: string, value: CachedResult, ttl: number): Promise<void> {
    await redis.set(`hash:${hash}`, JSON.stringify(value), "EX", ttl);
  },

  async get(hash: string): Promise<CachedResult | null> {
    const [statusData, logs] = await Promise.all([
      redis.get(`hash:${hash}`),
      redis.get(`logs:${hash}`),
    ]);

    if (!statusData) return null;

    const data = JSON.parse(statusData) as CachedResult;

    const finalResult: CachedResult = {
      status: data.status,
    };

    const combinedLogs = logs ?? data.result;
    if (combinedLogs) finalResult.result = combinedLogs;
    if (data.error) finalResult.error = data.error;

    return finalResult;
  },

  async publish(hash: string, message: string): Promise<void> {
    await pub.publish(`hash:${hash}`, message);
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
      await sub.unsubscribe(channel);
      sub.removeListener("message", handler);
    };
  },

  async appendLog(hash: string, text: string): Promise<void> {
    const key = `logs:${hash}`;
    await redis.append(key, text);
    await redis.expire(key, config.cacheTTLSeconds);
  },
} as const;
