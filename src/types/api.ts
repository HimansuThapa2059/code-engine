import { Response } from "express";
import { JobStatus } from "./types";

export interface ExecutionResult {
  jobId: string;
  status: JobStatus;
  output: string | null;
  error: string | null;
  language?: string;
  cached?: boolean;
}

export type StreamPacket =
  | { type: "stdout" | "stderr"; text: string; jobId: string }
  | {
      type: "status";
      status: JobStatus;
      output: string | null;
      error: string | null;
      jobId: string;
    };

export interface ApiSuccess<T> {
  success: true;
  data: T;
}

export interface ApiError {
  success: false;
  error: string;
}

export function sendSuccess<T>(
  res: Response,
  data: T,
  status = 200,
): Response<ApiSuccess<T>> {
  return res.status(status).json({
    success: true,
    data,
  });
}

export function sendError(
  res: Response,
  error: unknown,
  status = 400,
): Response<ApiError> {
  const message =
    error instanceof Error
      ? error.message
      : String(error ?? "Internal server error");

  return res.status(status).json({
    success: false,
    error: message,
  });
}
