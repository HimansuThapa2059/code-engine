import Redis from "ioredis";
import { CachedResult, JobStatus } from "../types/types";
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

const listeners = new Map<string, Set<() => void>>();

sub.on("message", (channel: string) => {
  listeners.get(channel)?.forEach((callback) => callback());
});

export const isRedisReady = (): Promise<boolean> =>
  Promise.race([
    redis.ping().then(
      () => true,
      () => false,
    ),
    new Promise<boolean>((resolve) => setTimeout(resolve, 500, false)),
  ]);

const isRunning = (status: JobStatus) =>
  status === "queued" || status === "running";

export type JobUpdate = Omit<CachedResult, "result"> & {
  text: string;
  position: number;
};

export const resultCache = {
  async get(hash: string): Promise<CachedResult | null> {
    const [saved, log] = await redis.mget(`hash:${hash}`, `logs:${hash}`);
    if (!saved) return null;

    const data = JSON.parse(saved) as CachedResult;
    return isRunning(data.status) ? { ...data, result: log ?? "" } : data;
  },

  // Reads only the output after a position, which is counted in bytes
  async getUpdate(hash: string, position: number): Promise<JobUpdate | null> {
    const replies = await redis
      .multi()
      .get(`hash:${hash}`)
      .strlen(`logs:${hash}`)
      .getrange(`logs:${hash}`, position, -1)
      .exec();
    const [saved, length, newText] = (replies ?? []).map(([, value]) => value);
    if (!saved) return null;

    const { result, ...job } = JSON.parse(saved as string) as CachedResult;

    if (!isRunning(job.status)) {
      const output = Buffer.from(result);
      return {
        ...job,
        text: output.subarray(position).toString(),
        position: output.length,
      };
    }

    // The output starts again when the job runs a second time
    if ((length as number) < position) return this.getUpdate(hash, 0);

    return { ...job, text: newText as string, position: length as number };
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

  async notify(hash: string): Promise<void> {
    await pub.publish(`hash:${hash}`, "updated");
  },

  async subscribe(
    hash: string,
    callback: () => void,
  ): Promise<() => Promise<void>> {
    const channel = `hash:${hash}`;

    const callbacks = listeners.get(channel) ?? new Set();

    callbacks.add(callback);
    listeners.set(channel, callbacks);
    await sub.subscribe(channel);

    return async () => {
      callbacks.delete(callback);
      if (callbacks.size > 0) return;

      listeners.delete(channel);
      await sub.unsubscribe(channel);
    };
  },

  async appendLog(hash: string, text: string, fullLog: string): Promise<void> {
    const key = `logs:${hash}`;
    const length = await redis.append(key, text);

    // Redis may have restarted and lost the first part
    if (length !== Buffer.byteLength(fullLog)) await redis.set(key, fullLog);
    await redis.expire(key, config.cacheTTLSeconds);
  },
} as const;
