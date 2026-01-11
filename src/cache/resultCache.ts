import Redis from "ioredis";
import { CachedResult } from "../types/types";
import { config } from "../config";

export const redis = new Redis({
  host: config.redisHost,
  port: config.redisPort,
  db: config.redisDB,
  maxRetriesPerRequest: null,
  ...(config.redisPassword && { password: config.redisPassword }),
});

export const resultCache = {
  async set(
    hash: string,
    value: CachedResult,
    ttlSeconds: number
  ): Promise<void> {
    await redis.set(`hash:${hash}`, JSON.stringify(value), "EX", ttlSeconds);
  },

  async get(hash: string): Promise<CachedResult | null> {
    const value = await redis.get(`hash:${hash}`);
    return value ? JSON.parse(value) : null;
  },
} as const;
