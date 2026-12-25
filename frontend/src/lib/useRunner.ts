import { useCallback, useEffect, useRef, useState } from "react";
import {
  getJob,
  isFinished,
  streamJob,
  submitCode,
  type Job,
  type JobStatus,
} from "./api";

export type RunState = {
  status: "idle" | "failed" | JobStatus;
  output: string;
  error: string | null;
  errorCode: string | null;
  jobId: string | null;
  cached: boolean;
  durationMs: number | null;
};

const POLL_INTERVAL_MS = 2000;

const initialState: RunState = {
  status: "idle",
  output: "",
  error: null,
  errorCode: null,
  jobId: null,
  cached: false,
  durationMs: null,
};

const wait = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

export function useRunner() {
  const [run, setRun] = useState<RunState>(initialState);
  const current = useRef<AbortController | null>(null);

  useEffect(() => () => current.current?.abort(), []);

  const reset = useCallback(() => {
    current.current?.abort();
    setRun(initialState);
  }, []);

  const start = useCallback(async (language: string, code: string) => {
    current.current?.abort();
    const controller = new AbortController();
    const { signal } = controller;
    current.current = controller;

    const startedAt = performance.now();
    let done = false;

    const update = (changes: Partial<RunState>) => {
      if (!signal.aborted) setRun((prev) => ({ ...prev, ...changes }));
    };

    const finish = (job: Job) => {
      done = true;
      update({
        status: job.status,
        output: job.result,
        error: job.error?.message ?? null,
        errorCode: job.error?.code ?? null,
        durationMs: performance.now() - startedAt,
      });
      controller.abort();
    };

    setRun({ ...initialState, status: "queued" });

    try {
      const job = await submitCode(language, code, signal);
      update({ jobId: job.jobId, cached: job.cached ?? false });

      if (isFinished(job.status)) {
        finish(job);
        return;
      }

      let output = "";
      let streaming: Promise<void> | null = streamJob(
        job.jobId,
        signal,
        (packet) => {
          if (packet.type !== "status") {
            output += packet.text;
            update({ output });
          } else if (!isFinished(packet.status)) {
            update({ status: packet.status });
          }
        },
      )
        .catch(() => {})
        .finally(() => {
          streaming = null;
        });

      // The stream gives live output, the saved job has the final result
      while (!done && !signal.aborted) {
        const nextPoll = wait(POLL_INTERVAL_MS);
        await (streaming ? Promise.race([streaming, nextPoll]) : nextPoll);

        const latest = await getJob(job.jobId, signal);
        if (isFinished(latest.status)) finish(latest);
        else update({ status: latest.status });
      }
    } catch (err) {
      update({
        status: "failed",
        error: err instanceof Error ? err.message : "Something went wrong.",
      });
      controller.abort();
    }
  }, []);

  return { run, start, reset };
}
