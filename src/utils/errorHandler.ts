import { type Response } from "express";

export function handleError(
  res: Response,
  statusCode: number,
  message: string,
  errors?: any
) {
  return res.status(statusCode).json({
    success: false,
    status: statusCode,
    message,
    errors,
  });
}
