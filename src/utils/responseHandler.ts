import { type Response } from "express";

export function handleResponse<T>(
  res: Response,
  statusCode: number,
  message: string,
  data: T
) {
  return res.status(statusCode).json({
    success: true,
    status: statusCode,
    message,
    data,
  });
}
