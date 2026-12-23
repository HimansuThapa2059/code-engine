import "./env";
import { LogLevel } from "../logger";
import {
  optionalEnv,
  parseEnum,
  parseNonNegativeNumber,
  parsePositiveNumber,
  parseSize,
  requireEnv,
} from "../utils/envParsers";

function parseLogLevel(value: string): LogLevel {
  return LogLevel[
    parseEnum(value, "LOG_LEVEL", ["DEBUG", "INFO", "WARN", "ERROR"])
  ];
}

export type Config = Readonly<{
  // Server
  port: number;
  logLevel: LogLevel;

  // Code limits
  maxCodeSizeBytes: number;
  codeExecTimeoutMs: number;
  podDeadlineBufferSeconds: number;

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
  redisPassword: string | undefined;
  redisDB: number;

  // Admin
  adminUsername: string;
  adminPassword: string | undefined;
}>;

export const config: Config = Object.freeze({
  // Server
  port: parsePositiveNumber(requireEnv("PORT", "3000"), "PORT"),
  logLevel: parseLogLevel(requireEnv("LOG_LEVEL", "INFO")),

  // Code limits
  maxCodeSizeBytes: parseSize(requireEnv("MAX_CODE_SIZE", "50kb"), "MAX_CODE_SIZE"),
  codeExecTimeoutMs: parsePositiveNumber(
    requireEnv("CODE_EXEC_TIMEOUT_MS", "10000"),
    "CODE_EXEC_TIMEOUT_MS"
  ),
  podDeadlineBufferSeconds: parseNonNegativeNumber(
    requireEnv("POD_DEADLINE_BUFFER_SECONDS", "5"),
    "POD_DEADLINE_BUFFER_SECONDS"
  ),

  // Queue / Worker
  maxQueueSize: parsePositiveNumber(
    requireEnv("MAX_QUEUE_SIZE", "20"),
    "MAX_QUEUE_SIZE"
  ),
  workerConcurrency: parsePositiveNumber(
    requireEnv("WORKER_CONCURRENCY", "5"),
    "WORKER_CONCURRENCY"
  ),
  maxWorkerRetries: parseNonNegativeNumber(
    requireEnv("MAX_WORKER_RETRIES", "3"),
    "MAX_WORKER_RETRIES"
  ),
  backoffDelayMs: parseNonNegativeNumber(
    requireEnv("BACKOFF_DELAY_MS", "5000"),
    "BACKOFF_DELAY_MS"
  ),

  // Cache
  cacheTTLSeconds: parsePositiveNumber(
    requireEnv("CACHE_TTL_SECONDS", "900"),
    "CACHE_TTL_SECONDS"
  ),

  // Redis
  redisHost: requireEnv("REDIS_HOST", "localhost"),
  redisPort: parsePositiveNumber(requireEnv("REDIS_PORT", "6379"), "REDIS_PORT"),
  redisPassword: optionalEnv("REDIS_PASSWORD"),
  redisDB: parseNonNegativeNumber(requireEnv("REDIS_DB", "0"), "REDIS_DB"),

  // Admin
  adminUsername: requireEnv("ADMIN_USERNAME", "admin"),
  adminPassword: optionalEnv("ADMIN_PASSWORD"),
});
