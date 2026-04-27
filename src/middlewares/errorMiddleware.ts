import { type Request, type Response, type NextFunction } from "express";
import { logger } from "../logger";

interface CustomError extends Error {
  status?: number;
  errors?: any;
}

export const errorMiddleware = (
  err: CustomError,
  req: Request,
  res: Response,
  _next: NextFunction
) => {
  const statusCode = err.status || 500;
  const message = err.message || "Something went wrong";
  const logPayload = {
    method: req.method,
    path: req.originalUrl,
    statusCode,
    errorName: err.name,
    errors: err.errors || null,
  };

  if (statusCode >= 500) {
    logger.error("Request failed", logPayload, err);
  } else {
    logger.warn("Request failed", logPayload);
  }

  res.status(statusCode).json({
    success: false,
    status: statusCode,
    message,
    errors: err.errors || null,
  });
};
