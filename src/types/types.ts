export type JobStatus = "queued" | "running" | "success" | "error";

export type CachedResult = {
  jobId: string;
  status: JobStatus;
  result?: string;
  error?: string;
};
