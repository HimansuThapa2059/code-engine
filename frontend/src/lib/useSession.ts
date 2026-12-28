import { useCallback, useEffect, useRef, useState } from "react";
import { openSocket, type Exit, type ServerMessage } from "./api";
import type { TerminalHandle } from "../components/Terminal";

const RECONNECT_DELAY_MS = 1000;
const RECONNECT_FOR_MS = 15_000;
const STORAGE_KEY = "code-engine:session";

export type SessionState = {
  status: "idle" | "starting" | "waiting" | "running" | "ended" | "refused";
  position: number | null;
  exit: Exit | null;
  error: string | null;
  // When the program stops if nothing is typed
  idleUntil: number | null;
  isReconnecting: boolean;
  durationMs: number | null;
};

const initialState: SessionState = {
  status: "idle",
  position: null,
  exit: null,
  error: null,
  idleUntil: null,
  isReconnecting: false,
  durationMs: null,
};

// Kept for this tab only, so a page refresh can continue the session
const savedSession = {
  get: () => {
    try {
      return sessionStorage.getItem(STORAGE_KEY);
    } catch {
      return null;
    }
  },
  set: (id: string | null) => {
    try {
      if (id) sessionStorage.setItem(STORAGE_KEY, id);
      else sessionStorage.removeItem(STORAGE_KEY);
    } catch {}
  },
};

export function useSession(terminal: React.RefObject<TerminalHandle | null>) {
  const [session, setSession] = useState<SessionState>(initialState);
  const close = useRef<() => void>(() => {});
  const send = useRef<(message: object) => void>(() => {});

  const update = useCallback(
    (changes: Partial<SessionState>) =>
      setSession((prev) => ({ ...prev, ...changes })),
    [],
  );

  const connect = useCallback(
    (first: { language: string; code: string } | { sessionId: string }) => {
      close.current();
      terminal.current?.clear();
      const isRefresh = "sessionId" in first;
      setSession({ ...initialState, status: "starting" });

      let sessionId = isRefresh ? first.sessionId : null;
      let seq = 0;
      let startedAt: number | null = null;
      let lostAt: number | null = null;
      let isDone = false;
      let socket: WebSocket;
      let retry: ReturnType<typeof setTimeout> | undefined;

      const finish = (changes: Partial<SessionState>) => {
        isDone = true;
        savedSession.set(null);
        update({ idleUntil: null, isReconnecting: false, ...changes });
      };

      const receive = (message: ServerMessage) => {
        if ("seq" in message) seq = message.seq;

        switch (message.type) {
          case "created":
            sessionId = message.sessionId;
            savedSession.set(sessionId);
            lostAt = null;
            update({ isReconnecting: false });
            break;
          case "waiting":
            update({ status: "waiting", position: message.position });
            break;
          case "running":
            startedAt = performance.now();
            update({ status: "running" });
            terminal.current?.focus();
            break;
          case "output":
            terminal.current?.write(message.data);
            break;
          case "idle":
            update({ idleUntil: Date.now() + message.secondsLeft * 1000 });
            break;
          case "active":
            update({ idleUntil: null });
            break;
          case "exit":
            finish({
              status: "ended",
              exit: message,
              // Not known after a refresh, because the start was missed
              durationMs:
                startedAt === null || isRefresh
                  ? null
                  : performance.now() - startedAt,
            });
            break;
          case "error":
            finish(
              isRefresh && message.code === "SESSION_NOT_FOUND"
                ? { status: "idle" }
                : { status: "refused", error: message.message },
            );
        }
      };

      const open = () => {
        socket = openSocket();
        const current = socket;

        current.onopen = () => {
          const size = terminal.current?.size() ?? { cols: 80, rows: 24 };
          if (sessionId) {
            send.current({ type: "resume", sessionId, from: seq });
            send.current({ type: "resize", ...size });
          } else if (!isRefresh) {
            send.current({ type: "start", ...first, ...size });
          }
        };
        current.onmessage = ({ data }) => receive(JSON.parse(data));
        current.onclose = () => {
          if (isDone) return;

          lostAt ??= Date.now();
          if (!sessionId || Date.now() - lostAt > RECONNECT_FOR_MS) {
            finish({
              status: "refused",
              error: sessionId
                ? "The connection was lost. Run your program again."
                : "Can't reach the server. Check that it is running.",
            });
            return;
          }
          update({ isReconnecting: true });
          retry = setTimeout(open, RECONNECT_DELAY_MS);
        };
      };

      send.current = (message) => {
        if (socket.readyState === WebSocket.OPEN) {
          socket.send(JSON.stringify(message));
        }
      };
      close.current = () => {
        isDone = true;
        clearTimeout(retry);
        socket.close();
      };
      open();
    },
    [terminal, update],
  );

  useEffect(() => {
    const id = savedSession.get();
    if (id) connect({ sessionId: id });
    return () => close.current();
  }, [connect]);

  const start = useCallback(
    (language: string, code: string) => connect({ language, code }),
    [connect],
  );

  const stop = useCallback(() => {
    send.current({ type: "stop" });
    setSession((prev) => {
      // Leaving the line has no result to wait for
      if (prev.status !== "waiting") return prev;
      savedSession.set(null);
      return initialState;
    });
  }, []);

  const reset = useCallback(() => {
    send.current({ type: "stop" });
    close.current();
    savedSession.set(null);
    terminal.current?.clear();
    setSession(initialState);
  }, [terminal]);

  const type = useCallback(
    (data: string) => send.current({ type: "input", data }),
    [],
  );
  const resize = useCallback(
    (size: { cols: number; rows: number }) =>
      send.current({ type: "resize", ...size }),
    [],
  );

  return { session, start, stop, reset, type, resize };
}
