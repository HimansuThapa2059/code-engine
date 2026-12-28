import { z } from "zod";
import { languages } from "../lib/language";

const size = {
  cols: z.number().int().min(10).max(500),
  rows: z.number().int().min(2).max(200),
};

export const clientMessageSchema = z.discriminatedUnion("type", [
  z.strictObject({
    type: z.literal("start"),
    language: z
      .string()
      .refine((language) => Object.hasOwn(languages, language), {
        message: "Unsupported language",
      }),
    code: z
      .string()
      .refine((code) => code.trim() !== "", "Code is required")
      .max(10_000, "Code is too long"),
    ...size,
  }),
  // Continues after a page refresh or a lost connection
  z.strictObject({
    type: z.literal("resume"),
    sessionId: z.uuid(),
    from: z.number().int().min(0),
  }),
  z.strictObject({ type: z.literal("input"), data: z.string().max(16_384) }),
  z.strictObject({ type: z.literal("resize"), ...size }),
  z.strictObject({ type: z.literal("stop") }),
]);

export type ClientMessage = z.infer<typeof clientMessageSchema>;
export type StartMessage = Extract<ClientMessage, { type: "start" }>;
export type WorkerInput = Extract<
  ClientMessage,
  { type: "input" | "resize" | "stop" }
>;

export type ExitCode =
  | "RUNTIME_ERROR"
  | "TIMEOUT"
  | "OUT_OF_MEMORY"
  | "OUTPUT_LIMIT"
  | "IDLE"
  | "SESSION_LIMIT"
  | "STOPPED"
  | "SESSION_LOST"
  | "INTERNAL_ERROR";

export type ExitEvent = {
  type: "exit";
  status: "success" | "error" | "stopped";
  code: ExitCode | null;
  message: string | null;
  exitCode: number | null;
};

// Saved in Redis, so a client that comes back gets everything it missed
export type SessionEvent =
  | { type: "running" }
  | { type: "output"; data: string }
  | { type: "idle"; secondsLeft: number }
  | { type: "active" }
  | ExitEvent;

export type SessionErrorCode =
  | "INVALID_MESSAGE"
  | "SERVER_BUSY"
  | "TOO_MANY_SESSIONS"
  | "TOO_MANY_REQUESTS"
  | "SESSION_NOT_FOUND"
  | "INTERNAL_ERROR";

export type ServerMessage =
  | { type: "created"; sessionId: string }
  | { type: "waiting"; position: number }
  | { type: "error"; code: SessionErrorCode; message: string }
  | (SessionEvent & { seq: number });

export class SessionError extends Error {
  constructor(
    readonly code: SessionErrorCode,
    message: string,
  ) {
    super(message);
  }
}
