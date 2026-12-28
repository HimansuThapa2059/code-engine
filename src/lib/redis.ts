import Redis, { RedisOptions } from "ioredis";
import { config } from "../config";

export const redisOptions = {
  host: config.redisHost,
  port: config.redisPort,
  db: config.redisDB,
  maxRetriesPerRequest: null,
  ...(config.redisPassword && { password: config.redisPassword }),
} satisfies RedisOptions;

export const redis = new Redis(redisOptions);
const subscriber = new Redis(redisOptions);

const listeners = new Map<string, Set<() => void>>();

subscriber.on("message", (channel: string) => {
  listeners.get(channel)?.forEach((callback) => callback());
});

export async function subscribe(
  channel: string,
  callback: () => void,
): Promise<() => Promise<void>> {
  const callbacks = listeners.get(channel) ?? new Set();
  callbacks.add(callback);
  listeners.set(channel, callbacks);
  await subscriber.subscribe(channel);

  return async () => {
    callbacks.delete(callback);
    if (callbacks.size > 0 || listeners.get(channel) !== callbacks) return;

    listeners.delete(channel);
    await subscriber.unsubscribe(channel);
  };
}

export const isRedisReady = (): Promise<boolean> =>
  Promise.race([
    redis.ping().then(
      () => true,
      () => false,
    ),
    new Promise<boolean>((resolve) => setTimeout(resolve, 500, false)),
  ]);

export async function closeRedis() {
  await Promise.all([redis.quit(), subscriber.quit()]);
}
