import { NextFunction, Request, Response } from "express";
import { logger } from "../logger";
import { sendError } from "../types/api";
import { AppError } from "../utils/errors";

function toAppError(err: Error & { status?: number }): AppError {
  if (err instanceof AppError) return err;

  // Bad requests, like a broken URL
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

  if (status >= 500) {
    logger.error("Request failed", logPayload, err);
  } else {
    logger.warn("Request failed", logPayload);
  }

  if (res.headersSent) {
    next(err);
    return;
  }

  sendError(res, { code, message, ...(details ? { details } : {}) }, status);
};
