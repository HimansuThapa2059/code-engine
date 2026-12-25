import { useEffect, useRef } from "react";
import type { RunState } from "../lib/useRunner";
import { Panel } from "./Panel";
import { StatusBadge } from "./StatusBadge";

function getMessage({ status, output, error }: RunState): string | null {
  switch (status) {
    case "idle":
      return "Run your code to see the output here.";
    case "queued":
      return "Waiting for a worker...";
    case "running":
      return output ? null : "Starting a container...";
    case "success":
      return output ? null : "Finished without printing anything.";
    default:
      return error;
  }
}

const formatDuration = (ms: number) =>
  ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(1)} s`;

export function OutputPanel({ run }: { run: RunState }) {
  const scroller = useRef<HTMLDivElement>(null);
  const pinned = useRef(true);
  const message = getMessage(run);
  const failed = ["error", "timeout", "failed"].includes(run.status);

  useEffect(() => {
    const element = scroller.current;
    if (element && pinned.current) element.scrollTop = element.scrollHeight;
  }, [run.output, message]);

  return (
    <Panel
      title="Output"
      aside={<StatusBadge run={run} />}
      footer={
        run.durationMs === null ? (
          <span>Each run gets its own isolated container.</span>
        ) : (
          <>
            <span>
              {run.cached ? "Loaded from cache in " : "Finished in "}
              {formatDuration(run.durationMs)}
            </span>
            <span className="font-mono" title={run.jobId ?? undefined}>
              Job {run.jobId?.slice(0, 8)}
            </span>
          </>
        )
      }
    >
      <div
        ref={scroller}
        tabIndex={0}
        aria-label="Program output"
        className="h-full overflow-auto px-5 py-4 -outline-offset-2"
        onScroll={({ currentTarget: el }) => {
          pinned.current = el.scrollHeight - el.scrollTop - el.clientHeight < 24;
        }}
      >
        {run.output && (
          <pre className="font-mono text-sm leading-[1.7] break-words whitespace-pre-wrap">
            {run.output}
          </pre>
        )}
        {message && (
          <p
            className={`text-sm leading-relaxed ${run.output ? "mt-4 border-t border-line pt-4" : ""} ${failed ? "font-medium text-ink" : "text-muted"}`}
          >
            {message}
          </p>
        )}
      </div>
    </Panel>
  );
}
