import { useEffect, useState, type Ref } from "react";
import type { Capacity } from "../lib/api";
import type { SessionState } from "../lib/useSession";
import { Panel } from "./Panel";
import { StatusBadge } from "./StatusBadge";
import { Terminal, type TerminalHandle } from "./Terminal";

type TerminalPanelProps = {
  terminal: Ref<TerminalHandle>;
  session: SessionState;
  capacity: Capacity | null;
  onType: (data: string) => void;
  onResize: (size: { cols: number; rows: number }) => void;
};

const formatTime = (seconds: number) =>
  seconds % 60 === 0
    ? `${seconds / 60} ${seconds === 60 ? "minute" : "minutes"}`
    : `${seconds} seconds`;

const formatDuration = (ms: number) =>
  ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(1)} s`;

function useCountdown(until: number | null): number | null {
  const [, tick] = useState(0);
  useEffect(() => {
    if (until === null) return;
    const timer = setInterval(() => tick((count) => count + 1), 500);
    return () => clearInterval(timer);
  }, [until]);
  return until === null
    ? null
    : Math.max(0, Math.ceil((until - Date.now()) / 1000));
}

function getPlaceholder({ status, position, error }: SessionState) {
  switch (status) {
    case "idle":
      return {
        title: "Run your code to start the terminal",
        text: "If your program asks for something, type your answer here.",
      };
    case "waiting":
      return {
        title: `You are number ${position} in line`,
        text: "All places are taken. Your program starts by itself when it's your turn, so keep this page open.",
      };
    case "refused":
      return { title: "Your program did not run", text: error };
    default:
      return null;
  }
}

export function TerminalPanel({
  terminal,
  session,
  capacity,
  onType,
  onResize,
}: TerminalPanelProps) {
  const { status, exit, isReconnecting, durationMs } = session;
  const placeholder = getPlaceholder(session);
  const secondsLeft = useCountdown(session.idleUntil);

  const notice = isReconnecting
    ? "Connection lost. Trying to connect again..."
    : secondsLeft !== null
      ? `Are you still there? Type something, or your program stops in ${secondsLeft} s.`
      : status === "ended" && exit?.message
        ? exit.message
        : null;

  return (
    <Panel
      title="Terminal"
      aside={<StatusBadge session={session} />}
      footer={
        <>
          <span>
            {status === "ended" && durationMs !== null
              ? `Finished in ${formatDuration(durationMs)}`
              : capacity
                ? `Stops after ${formatTime(capacity.idleTimeoutSeconds)} without typing`
                : "Each program gets its own isolated container"}
          </span>
          {capacity && (
            <span>
              {capacity.running} of {capacity.maxRunning} places in use
              {capacity.waiting > 0 && `, ${capacity.waiting} waiting`}
            </span>
          )}
        </>
      }
    >
      <div className="flex h-full flex-col">
        <div className="relative min-h-0 flex-1">
          <div className="absolute inset-0 py-4 pr-1 pl-5">
            <Terminal
              ref={terminal}
              isActive={status === "running" && !isReconnecting}
              onType={onType}
              onResize={onResize}
            />
          </div>
          {placeholder && (
            <div
              role="status"
              className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-surface px-8 text-center"
            >
              <p className="font-serif text-xl font-semibold text-balance">
                {placeholder.title}
              </p>
              <p className="max-w-sm text-sm leading-relaxed text-pretty text-muted">
                {placeholder.text}
              </p>
            </div>
          )}
        </div>
        {notice && (
          <p
            role={secondsLeft === null ? "status" : "alert"}
            className={`shrink-0 border-t border-line px-5 py-3 text-sm font-medium ${
              isReconnecting || secondsLeft !== null
                ? "bg-warning-soft text-warning"
                : "text-ink"
            }`}
          >
            {notice}
          </p>
        )}
      </div>
    </Panel>
  );
}
