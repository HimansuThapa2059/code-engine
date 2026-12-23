import { ApiErrorCode } from "../types/api";

export class AppError extends Error {
  constructor(
    readonly status: number,
    readonly code: ApiErrorCode,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = new.target.name;
  }
}

export class NotFoundError extends AppError {
  constructor(code: ApiErrorCode, message: string) {
    super(404, code, message);
  }
}

export class UnauthorizedError extends AppError {
  constructor(message = "Unauthorized") {
    super(401, "UNAUTHORIZED", message);
  }
}

export class ValidationError extends AppError {
  constructor(message: string, details?: unknown) {
    super(400, "INVALID_REQUEST", message, details);
  }
}

export class QueueFullError extends AppError {
  constructor(readonly retryAfterSeconds: number) {
    super(
      503,
      "QUEUE_FULL",
      `The queue is full. Try again in ${retryAfterSeconds} seconds.`,
    );
  }
}
