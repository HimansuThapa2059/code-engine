import { NextFunction, Request, Response } from "express";
import { logger } from "../logger";
import { ApiErrorCode, sendError } from "../types/api";
import { AppError, RetryLaterError } from "../utils/errors";

// Errors thrown by express.json() have a type instead of a code
const bodyErrors: Record<string, [number, ApiErrorCode, string]> = {
  "entity.parse.failed": [400, "INVALID_JSON", "Request body is not valid JSON"],
  "entity.too.large": [413, "REQUEST_TOO_LARGE", "Request body is too large"],
};

function toAppError(
  err: Error & { type?: string; status?: number },
): AppError {
  if (err instanceof AppError) return err;

  const bodyError = bodyErrors[err.type ?? ""];
  if (bodyError) return new AppError(...bodyError);

  // Other bad requests, like an unsupported encoding or a broken URL
  if (err.status && err.status >= 400 && err.status < 500) {
    return new AppError(
      err.status,
      "INVALID_REQUEST",
      "The request could not be read",
    );
  }

  return new AppError(500, "INTERNAL_ERROR", "Something went wrong");
}

export const errorMiddleware = (
  err: Error,
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  const { status, code, message, details } = toAppError(err);
  const logPayload = {
    method: req.method,
    path: req.originalUrl,
    status,
    code,
    details: details ?? null,
  };

  if (status >= 500 && code !== "QUEUE_FULL") {
    logger.error("Request failed", logPayload, err);
  } else {
    logger.warn("Request failed", logPayload);
  }

  if (res.headersSent) {
    next(err);
    return;
  }

  if (err instanceof RetryLaterError) {
    res.setHeader("Retry-After", err.retryAfterSeconds);
  }

  sendError(res, { code, message, ...(details ? { details } : {}) }, status);
};
