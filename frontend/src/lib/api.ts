const API_URL = import.meta.env.VITE_API_URL ?? "/api";

export type Capacity = {
  running: number;
  maxRunning: number;
  waiting: number;
  maxWaiting: number;
  idleTimeoutSeconds: number;
};

export type Exit = {
  status: "success" | "error" | "stopped";
  code: string | null;
  message: string | null;
  exitCode: number | null;
};

export type ServerMessage =
  | { type: "created"; sessionId: string }
  | { type: "waiting"; position: number }
  | { type: "error"; code: string; message: string }
  | ((
      | { type: "running" | "active" }
      | { type: "output"; data: string }
      | { type: "idle"; secondsLeft: number }
      | ({ type: "exit" } & Exit)
    ) & { seq: number });

export function openSocket(): WebSocket {
  const url = new URL(`${API_URL}/sessions`, location.href);
  url.protocol = url.protocol.replace("http", "ws");
  return new WebSocket(url);
}

export async function getCapacity(signal: AbortSignal): Promise<Capacity> {
  const res = await fetch(`${API_URL}/capacity`, { signal });
  if (!res.ok) throw new Error("Could not load the capacity");
  return (await res.json()).data;
}
