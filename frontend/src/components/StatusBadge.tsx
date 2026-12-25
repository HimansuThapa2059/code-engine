import type { RunState } from "../lib/useRunner";

export function getStatus({ status, errorCode }: RunState) {
  switch (status) {
    case "queued":
      return { label: "Waiting", style: "bg-accent-soft text-accent" };
    case "running":
      return { label: "Running", style: "bg-accent-soft text-accent" };
    case "success":
      return { label: "Success", style: "bg-success-soft text-success" };
    case "timeout":
      return { label: "Timed out", style: "bg-warning-soft text-warning" };
    case "error":
      return errorCode === "OUT_OF_MEMORY"
        ? { label: "Out of memory", style: "bg-warning-soft text-warning" }
        : { label: "Error", style: "bg-danger-soft text-danger" };
    case "failed":
      return { label: "Not run", style: "bg-danger-soft text-danger" };
    default:
      return null;
  }
}

export function StatusBadge({ run }: { run: RunState }) {
  const status = getStatus(run);

  return (
    <span role="status">
      {status && (
        <span
          className={`inline-flex h-7 items-center rounded-md px-2.5 text-xs font-semibold ${status.style}`}
        >
          {status.label}
        </span>
      )}
    </span>
  );
}
