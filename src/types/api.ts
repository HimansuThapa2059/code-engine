import { Response } from "express";
import { JobError, JobStatus } from "./types";

export type ApiErrorCode =
  | "INVALID_REQUEST"
  | "INVALID_JSON"
  | "REQUEST_TOO_LARGE"
  | "UNAUTHORIZED"
  | "ROUTE_NOT_FOUND"
  | "JOB_NOT_FOUND"
  | "QUEUE_FULL"
  | "TOO_MANY_REQUESTS"
  | "TOO_MANY_RUNNING"
  | "INTERNAL_ERROR";

export interface JobResponse {
  jobId: string;
  status: JobStatus;
  result: string;
  error: JobError | null;
  exitCode: number | null;
}

export type StreamPacket =
  | { type: "stdout" | "stderr"; text: string; jobId: string }
  | {
      type: "status";
      status: JobStatus;
      error: JobError | null;
      exitCode: number | null;
      jobId: string;
    };

export interface ApiSuccess<T> {
  success: true;
  data: T;
}

export interface ApiError {
  success: false;
  error: {
    code: ApiErrorCode;
    message: string;
    details?: unknown;
  };
}

export function sendSuccess<T>(
  res: Response,
  data: T,
  status = 200,
): Response<ApiSuccess<T>> {
  return res.status(status).json({ success: true, data });
}

export function sendError(
  res: Response,
  error: ApiError["error"],
  status: number,
): Response<ApiError> {
  return res.status(status).json({ success: false, error });
}
