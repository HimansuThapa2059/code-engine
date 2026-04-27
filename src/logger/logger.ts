import { LogLevel } from "./log-level";

let CURRENT_LOG_LEVEL: LogLevel = LogLevel.INFO;
const COLORS_ENABLED =
  Boolean(process.stdout.isTTY) &&
  process.env["NO_COLOR"] === undefined &&
  process.env["NODE_ENV"] !== "test";

const RESET = "\u001b[0m";
const LEVEL_COLORS: Record<LogLevel, string> = {
  [LogLevel.DEBUG]: "\u001b[90m",
  [LogLevel.INFO]: "\u001b[36m",
  [LogLevel.WARN]: "\u001b[33m",
  [LogLevel.ERROR]: "\u001b[31m",
};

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

function colorize(level: LogLevel, text: string): string {
  if (!COLORS_ENABLED) return text;
  return `${LEVEL_COLORS[level]}${text}${RESET}`;
}

function log(level: LogLevel, ...args: unknown[]) {
  if (level < CURRENT_LOG_LEVEL) return;

  const timestamp = new Date().toISOString();
  const levelName = LogLevel[level];
  const message = args.map(format).join(" ");
  const output = `[${timestamp}] [${colorize(level, levelName)}] ${message}`;

  level >= LogLevel.ERROR ? console.error(output) : console.log(output);
}

export const logger = {
  debug: (...args: unknown[]) => log(LogLevel.DEBUG, ...args),
  info: (...args: unknown[]) => log(LogLevel.INFO, ...args),
  warn: (...args: unknown[]) => log(LogLevel.WARN, ...args),
  error: (...args: unknown[]) => log(LogLevel.ERROR, ...args),
} as const;
