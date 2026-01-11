export type JobStatus = "queued" | "running" | "success" | "error";

export type CachedResult = {
  status: JobStatus;
  result?: string;
  error?: string;
};
