import { LogLevel } from "./log-level";

let CURRENT_LOG_LEVEL: LogLevel = LogLevel.INFO;

export function setLogLevel(level: LogLevel) {
  CURRENT_LOG_LEVEL = level;
}

function format(arg: unknown): string {
  if (arg instanceof Error) {
    return arg.stack ?? arg.message;
  }
  if (typeof arg === "object" && arg !== null) {
    return JSON.stringify(arg, null, 2);
  }
  return String(arg);
}

function log(level: LogLevel, ...args: unknown[]) {
  if (level < CURRENT_LOG_LEVEL) return;

  const timestamp = new Date().toISOString();
  const levelName = LogLevel[level];
  const message = args.map(format).join(" ");
  const output = `[${timestamp}] [${levelName}] ${message}`;

  level >= LogLevel.ERROR ? console.error(output) : console.log(output);
}

export const logger = {
  debug: (...args: unknown[]) => log(LogLevel.DEBUG, ...args),
  info: (...args: unknown[]) => log(LogLevel.INFO, ...args),
  warn: (...args: unknown[]) => log(LogLevel.WARN, ...args),
  error: (...args: unknown[]) => log(LogLevel.ERROR, ...args),
} as const;
