export type JobStatus = "queued" | "running" | "success" | "error" | "timeout";

export type CachedResult = {
  status: JobStatus;
  result?: string;
  error?: string;
};
