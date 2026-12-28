import { createServer as createHttpServer } from "http";
import { app } from "./app";
import { closeRedis } from "./lib/redis";
import { attachSessions } from "./sessions/gateway";
import { sessionQueue } from "./sessions/queue";

export function createServer() {
  const server = createHttpServer(app);
  const closeSessions = attachSessions(server);

  const close = async () => {
    await closeSessions();
    await new Promise((resolve) => server.close(resolve));
    await sessionQueue.close();
    await closeRedis();
  };

  return { server, close };
}
