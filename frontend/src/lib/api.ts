const API_URL = import.meta.env.VITE_API_URL ?? "/api";
const UNREACHABLE = "Can't reach the API. Check that it is running.";

export type JobStatus = "queued" | "running" | "success" | "error" | "timeout";

export type Job = {
  jobId: string;
  status: JobStatus;
  result: string;
  error: { code: string; message: string } | null;
  cached?: boolean;
};

export type StreamPacket =
  | { type: "stdout" | "stderr"; text: string }
  | { type: "status"; status: JobStatus };

export const isFinished = (status: JobStatus) =>
  status === "success" || status === "error" || status === "timeout";

async function request(path: string, init?: RequestInit): Promise<Response> {
  const res = await fetch(API_URL + path, init).catch(() => {
    throw new Error(UNREACHABLE);
  });

  if (res.ok) return res;

  const body = await res.json().catch(() => null);
  throw new Error(body?.error?.message ?? UNREACHABLE);
}

export async function submitCode(
  language: string,
  code: string,
  signal: AbortSignal,
): Promise<Job> {
  const res = await request("/run", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ language, code }),
    signal,
  });
  return (await res.json()).data;
}

export async function getJob(jobId: string, signal: AbortSignal): Promise<Job> {
  const res = await request(`/status/${jobId}`, { signal });
  return (await res.json()).data;
}

export async function streamJob(
  jobId: string,
  signal: AbortSignal,
  onPacket: (packet: StreamPacket) => void,
) {
  const res = await request(`/status/${jobId}?stream=true`, { signal });
  if (!res.body) return;

  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) return;

    const lines = (buffer + value).split("\n");
    buffer = lines.pop() ?? "";

    for (const line of lines) {
      if (line.trim()) onPacket(JSON.parse(line));
    }
  }
}
