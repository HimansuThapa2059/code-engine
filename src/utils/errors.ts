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

// Tells the client when to try again
export class RetryLaterError extends AppError {
  constructor(
    status: number,
    code: ApiErrorCode,
    message: string,
    readonly retryAfterSeconds: number,
  ) {
    super(
      status,
      code,
      `${message} Try again in ${retryAfterSeconds} ${retryAfterSeconds === 1 ? "second" : "seconds"}.`,
    );
  }
}

export class QueueFullError extends RetryLaterError {
  constructor(retryAfterSeconds: number) {
    super(503, "QUEUE_FULL", "The queue is full.", retryAfterSeconds);
  }
}

export class RateLimitError extends RetryLaterError {
  constructor(retryAfterSeconds: number) {
    super(
      429,
      "TOO_MANY_REQUESTS",
      "You ran too many programs.",
      retryAfterSeconds,
    );
  }
}

export class TooManyRunningError extends AppError {
  constructor(limit: number) {
    super(
      429,
      "TOO_MANY_RUNNING",
      `You can run ${limit} ${limit === 1 ? "program" : "programs"} at the same time. Wait for one to finish.`,
    );
  }
}
