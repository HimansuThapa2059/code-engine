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
  /**
   * Stores execution result by content hash for deduplication.
   */
  async setByHash(
    hash: string,
    value: CachedResult,
    ttlSeconds: number
  ): Promise<void> {
    await redis.set(`hash:${hash}`, JSON.stringify(value), "EX", ttlSeconds);
  },

  async getByHash(hash: string): Promise<CachedResult | null> {
    const value = await redis.get(`hash:${hash}`);
    return value ? (JSON.parse(value) as CachedResult) : null;
  },

  /**
   * Maps jobId to hash to allow status lookup via /status/:jobId.
   */
  async setJobMapping(
    jobId: string,
    hash: string,
    ttlSeconds: number
  ): Promise<void> {
    await redis.set(`job:${jobId}`, hash, "EX", ttlSeconds);
  },

  async getHashByJobId(jobId: string): Promise<string | null> {
    return redis.get(`job:${jobId}`);
  },
} as const;
