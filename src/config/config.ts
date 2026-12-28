import "./env";
import { LogLevel } from "../logger";
import {
  optionalEnv,
  parseBoolean,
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
  trustProxy: boolean;

  // Code limits
  maxCodeSizeBytes: number;
  codeExecTimeoutMs: number;
  podDeadlineBufferSeconds: number;
  maxRunsPerMinute: number;
  maxRunsAtOnce: number;

  // Queue / Worker
  maxQueueSize: number;
  workerConcurrency: number;
  warmPodsPerLanguage: number;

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
  trustProxy: parseBoolean(requireEnv("TRUST_PROXY", "false"), "TRUST_PROXY"),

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
  maxRunsPerMinute: parsePositiveNumber(
    requireEnv("MAX_RUNS_PER_MINUTE", "10"),
    "MAX_RUNS_PER_MINUTE"
  ),
  maxRunsAtOnce: parsePositiveNumber(
    requireEnv("MAX_RUNS_AT_ONCE", "2"),
    "MAX_RUNS_AT_ONCE"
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
  warmPodsPerLanguage: parseNonNegativeNumber(
    requireEnv("WARM_PODS_PER_LANGUAGE", "1"),
    "WARM_PODS_PER_LANGUAGE"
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
