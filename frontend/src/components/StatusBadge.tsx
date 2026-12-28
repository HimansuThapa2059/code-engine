import type { SessionState } from "../lib/useSession";

const styles = {
  accent: "bg-accent-soft text-accent",
  success: "bg-success-soft text-success",
  warning: "bg-warning-soft text-warning",
  danger: "bg-danger-soft text-danger",
};

const exitLabels: Record<string, string> = {
  TIMEOUT: "Timed out",
  OUT_OF_MEMORY: "Out of memory",
  OUTPUT_LIMIT: "Too much output",
  IDLE: "Timed out",
  SESSION_LIMIT: "Timed out",
};

function getStatus({
  status,
  exit,
}: SessionState): [string, keyof typeof styles] | null {
  switch (status) {
    case "starting":
      return ["Starting", "accent"];
    case "waiting":
      return ["In line", "warning"];
    case "running":
      return ["Running", "accent"];
    case "refused":
      return ["Not run", "danger"];
    case "ended": {
      if (exit?.status === "success") return ["Finished", "success"];
      const label = exitLabels[exit?.code ?? ""];
      if (label) return [label, "warning"];
      return exit?.status === "stopped"
        ? ["Stopped", "warning"]
        : ["Error", "danger"];
    }
    default:
      return null;
  }
}

export function StatusBadge({ session }: { session: SessionState }) {
  const status = getStatus(session);

  return (
    <span role="status">
      {status && (
        <span
          className={`inline-flex h-7 items-center rounded-md px-2.5 text-xs font-semibold ${styles[status[1]]}`}
        >
          {status[0]}
        </span>
      )}
    </span>
  );
}
