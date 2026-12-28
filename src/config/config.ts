import "./env";
import { LogLevel } from "../logger";
import {
  optionalEnv,
  parseBoolean,
  parseEnum,
  parseInteger,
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
  allowedOrigins: readonly string[];
  trustProxy: boolean;

  // Places
  maxSessions: number;
  maxWaiting: number;
  maxSessionsPerPerson: number;
  maxStartsPerMinute: number;

  // Time limits
  idleTimeoutSeconds: number;
  maxSessionSeconds: number;
  cpuTimeSeconds: number;
  reconnectSeconds: number;

  // Worker
  warmPodsPerLanguage: number;

  // Redis
  redisHost: string;
  redisPort: number;
  redisPassword: string | undefined;
  redisDB: number;

  // Admin
  adminUsername: string;
  adminPassword: string | undefined;
}>;

const integer = (name: string, fallback: string, min?: number) =>
  parseInteger(requireEnv(name, fallback), name, min);

export const config: Config = Object.freeze({
  // Server
  port: integer("PORT", "3000", 0),
  logLevel: parseLogLevel(requireEnv("LOG_LEVEL", "INFO")),
  allowedOrigins: requireEnv("ALLOWED_ORIGINS", "http://localhost:5173")
    .split(",")
    .map((origin) => origin.trim()),
  trustProxy: parseBoolean(requireEnv("TRUST_PROXY", "false"), "TRUST_PROXY"),

  // Places
  maxSessions: integer("MAX_SESSIONS", "5"),
  maxWaiting: integer("MAX_WAITING", "20", 0),
  maxSessionsPerPerson: integer("MAX_SESSIONS_PER_PERSON", "2"),
  maxStartsPerMinute: integer("MAX_STARTS_PER_MINUTE", "20"),

  // Time limits
  idleTimeoutSeconds: integer("IDLE_TIMEOUT_SECONDS", "120"),
  maxSessionSeconds: integer("MAX_SESSION_SECONDS", "600"),
  cpuTimeSeconds: integer("CPU_TIME_SECONDS", "10"),
  reconnectSeconds: integer("RECONNECT_SECONDS", "15", 3),

  // Worker
  warmPodsPerLanguage: integer("WARM_PODS_PER_LANGUAGE", "1", 0),

  // Redis
  redisHost: requireEnv("REDIS_HOST", "localhost"),
  redisPort: integer("REDIS_PORT", "6379"),
  redisPassword: optionalEnv("REDIS_PASSWORD"),
  redisDB: integer("REDIS_DB", "0", 0),

  // Admin
  adminUsername: requireEnv("ADMIN_USERNAME", "admin"),
  adminPassword: optionalEnv("ADMIN_PASSWORD"),
});
