export type JobStatus = "queued" | "running" | "success" | "error" | "timeout";

export type JobErrorCode =
  | "RUNTIME_ERROR"
  | "TIMEOUT"
  | "OUT_OF_MEMORY"
  | "INTERNAL_ERROR";

export type JobError = {
  code: JobErrorCode;
  message: string;
};

export type CachedResult = {
  status: JobStatus;
  result: string;
  error: JobError | null;
  exitCode: number | null;
};
