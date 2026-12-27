import Redis from "ioredis";
import { config } from "../config";

export const redis = new Redis({
  host: config.redisHost,
  port: config.redisPort,
  db: config.redisDB,
  ...(config.redisPassword && { password: config.redisPassword }),
});

export async function flushRedis() {
  await redis.flushdb();
}

export async function closeRedis() {
  await redis.quit();
}
