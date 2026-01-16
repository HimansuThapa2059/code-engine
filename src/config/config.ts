import "./env";
import { LogLevel } from "../logger";
import { requireEnv, parseNumber, parseSize } from "../utils/envParsers";

function parseLogLevel(value: string): LogLevel {
  const key = value.toUpperCase() as keyof typeof LogLevel;
  return LogLevel[key] ?? LogLevel.INFO;
}

export type Config = Readonly<{
  // Server
  port: number;
  logLevel: LogLevel;

  // Code limits
  maxCodeSizeBytes: number;
  codeExecTimeoutMs: number;

  // Queue / Worker
  maxQueueSize: number;
  workerConcurrency: number;
  maxWorkerRetries: number;
  backoffDelayMs: number;

  // Cache
  cacheTTLSeconds: number;

  // Redis
  redisHost: string;
  redisPort: number;
  redisPassword?: string;
  redisDB: number;

  // K8s
  ttlAfterFinished: number; // sec
}>;

export const config: Config = Object.freeze({
  // Server
  port: parseNumber(requireEnv("PORT", "3000"), "PORT"),
  logLevel: parseLogLevel(requireEnv("LOG_LEVEL", "INFO")),

  // Code limits
  maxCodeSizeBytes: parseSize(requireEnv("MAX_CODE_SIZE", "50kb")),
  codeExecTimeoutMs: parseNumber(
    requireEnv("CODE_EXEC_TIMEOUT_MS", "10000"),
    "CODE_EXEC_TIMEOUT_MS"
  ),

  // Queue / Worker
  maxQueueSize: parseNumber(
    requireEnv("MAX_QUEUE_SIZE", "20"),
    "MAX_QUEUE_SIZE"
  ),
  workerConcurrency: parseNumber(
    requireEnv("WORKER_CONCURRENCY", "5"),
    "WORKER_CONCURRENCY"
  ),
  maxWorkerRetries: parseNumber(
    requireEnv("MAX_WORKER_RETRIES", "3"),
    "MAX_WORKER_RETRIES"
  ),
  backoffDelayMs: parseNumber(
    requireEnv("BACKOFF_DELAY_MS", "5000"),
    "BACKOFF_DELAY_MS"
  ),

  // Cache
  cacheTTLSeconds: parseNumber(
    requireEnv("CACHE_TTL_SECONDS", "900"),
    "CACHE_TTL_SECONDS"
  ),

  // Redis
  redisHost: requireEnv("REDIS_HOST", "localhost"),
  redisPort: parseNumber(requireEnv("REDIS_PORT", "6379"), "REDIS_PORT"),
  redisPassword: requireEnv("REDIS_PASSWORD", ""),
  redisDB: parseNumber(requireEnv("REDIS_DB", "0"), "REDIS_DB"),

  // K8s
  ttlAfterFinished: parseNumber(
    requireEnv("TTL_AFTER_FINISHED", "60"),
    "TTL_AFTER_FINISHED"
  ),
});
