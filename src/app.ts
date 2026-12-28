import express from "express";
import cors from "cors";
import { ExpressAdapter } from "@bull-board/express";
import { createBullBoard } from "@bull-board/api";
import { BullMQAdapter } from "@bull-board/api/bullMQAdapter";

import { config } from "./config";
import { NotFoundError } from "./utils/errors";
import { rootRouter } from "./routes/root.route";
import { healthRouter, runRouter, statusRouter } from "./routes";
import { adminAuth } from "./middlewares/adminAuth";
import { errorMiddleware } from "./middlewares/errorMiddleware";
import { runQueue } from "./queues/run.queue";

export const app = express();

// Behind a proxy, the client address is in the X-Forwarded-For header
app.set("trust proxy", config.trustProxy ? 1 : false);

app.use(cors({ exposedHeaders: ["Retry-After"] }));
app.use(express.json({ limit: config.maxCodeSizeBytes }));

// Routes
app.use(rootRouter);
app.use(healthRouter);
app.use(runRouter);
app.use(statusRouter);

// Queue Monitoring (Bull-board)
if (config.adminPassword) {
  const serverAdapter = new ExpressAdapter();
  serverAdapter.setBasePath("/admin/queues");

  createBullBoard({
    queues: [new BullMQAdapter(runQueue)],
    serverAdapter,
  });

  app.use(
    "/admin/queues",
    adminAuth(config.adminUsername, config.adminPassword),
    serverAdapter.getRouter(),
  );
}

// Error Handling
app.use((_req, _res, next) =>
  next(new NotFoundError("ROUTE_NOT_FOUND", "Route not found")),
);
app.use(errorMiddleware);
