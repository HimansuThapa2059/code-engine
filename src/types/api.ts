import { Response } from "express";

export type ApiErrorCode =
  | "INVALID_REQUEST"
  | "UNAUTHORIZED"
  | "ROUTE_NOT_FOUND"
  | "INTERNAL_ERROR";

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
