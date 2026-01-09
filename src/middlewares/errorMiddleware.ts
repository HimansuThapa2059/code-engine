import { type Request, type Response, type NextFunction } from "express";

interface CustomError extends Error {
  status?: number;
  errors?: any;
}

export const errorMiddleware = (
  err: CustomError,
  _req: Request,
  res: Response,
  _next: NextFunction
) => {
  console.error(err);

  const statusCode = err.status || 500;
  const message = err.message || "Something went wrong";

  res.status(statusCode).json({
    success: false,
    status: statusCode,
    message,
    errors: err.errors || null,
  });
};
