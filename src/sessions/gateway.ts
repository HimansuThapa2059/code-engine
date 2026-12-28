import { IncomingMessage, Server } from "http";
import { Duplex } from "stream";
import { WebSocket, WebSocketServer } from "ws";
import { config } from "../config";
import { logger } from "../logger";
import { Connection } from "./connection";
import { getPerson } from "./person";
import { getActiveIds, getWaitingIds } from "./queue";
import { sessionStore } from "./store";

const MAX_MESSAGE_BYTES = 64 * 1024;
const MAX_CONNECTIONS_PER_PERSON = 20;
const CHECK_INTERVAL_MS = 1000;
const PING_INTERVAL_MS = 20_000;

function refuse(socket: Duplex, status: string) {
  socket.end(`HTTP/1.1 ${status}\r\nConnection: close\r\n\r\n`);
}

// Browsers let any website open a WebSocket, so the origin is checked here.
// Other clients, like scripts, don't send one.
const isAllowedOrigin = ({ headers: { origin } }: IncomingMessage) =>
  origin === undefined || config.allowedOrigins.includes(origin);

export function attachSessions(server: Server) {
  const sockets = new WebSocketServer({
    noServer: true,
    maxPayload: MAX_MESSAGE_BYTES,
  });
  const connections = new Set<Connection>();
  const missing = new WeakSet<Connection>();
  const perPerson = new Map<string, number>();

  server.on("upgrade", (req, socket, head) => {
    socket.on("error", () => socket.destroy());

    if (req.url?.split("?")[0] !== "/sessions") {
      return refuse(socket, "404 Not Found");
    }
    if (!isAllowedOrigin(req)) return refuse(socket, "403 Forbidden");

    const person = getPerson(req);
    const count = perPerson.get(person) ?? 0;
    if (count >= MAX_CONNECTIONS_PER_PERSON) {
      return refuse(socket, "429 Too Many Requests");
    }

    sockets.handleUpgrade(req, socket, head, (ws) => {
      perPerson.set(person, (perPerson.get(person) ?? 0) + 1);
      const connection = new Connection(ws, person);
      connections.add(connection);

      let isResponding = true;
      ws.on("pong", () => (isResponding = true));
      const ping = setInterval(() => {
        if (!isResponding) return ws.terminate();
        isResponding = false;
        ws.ping();
      }, PING_INTERVAL_MS);

      ws.on("close", () => {
        clearInterval(ping);
        void connection.settled().then(() => connections.delete(connection));
        const left = (perPerson.get(person) ?? 1) - 1;
        if (left > 0) perPerson.set(person, left);
        else perPerson.delete(person);
      });
    });
  });

  // Updates places in line and finds sessions whose worker crashed
  async function checkSessions() {
    const open = [...connections].filter(
      ({ sessionId, isFinished }) => sessionId && !isFinished,
    );
    if (open.length === 0) return;

    const [waiting, active] = await Promise.all([
      getWaitingIds(),
      getActiveIds(),
    ]);

    for (const connection of open) {
      const id = connection.sessionId ?? "";
      const place = waiting.indexOf(id);

      if (place !== -1) connection.sendPosition(place + 1);
      else await connection.readEvents(); // in case a signal was lost

      if (place !== -1 || active.includes(id) || connection.isFinished) {
        missing.delete(connection);
      } else if (!missing.has(connection)) {
        missing.add(connection); // checked again, it may just be moving
      } else {
        await sessionStore.addEvent(id, {
          type: "exit",
          status: "error",
          code: "SESSION_LOST",
          message: "The connection to your program was lost. Run it again.",
          exitCode: null,
        });
      }
    }
  }

  let isChecking = false;
  const checking = setInterval(async () => {
    if (isChecking) return;
    isChecking = true;
    await checkSessions().catch((err) =>
      logger.warn("Session check failed", { error: err.message }),
    );
    isChecking = false;
  }, CHECK_INTERVAL_MS);

  return async function close() {
    clearInterval(checking);
    // Browsers connect again and continue where they stopped
    sockets.clients.forEach((ws: WebSocket) => ws.close(1012));
    sockets.close();
    await Promise.all([...connections].map(({ settled }) => settled()));
  };
}
