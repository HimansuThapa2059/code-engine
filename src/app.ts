import express from "express";
import cors from "cors";
import { ExpressAdapter } from "@bull-board/express";
import { createBullBoard } from "@bull-board/api";
import { BullMQAdapter } from "@bull-board/api/bullMQAdapter";

import { config } from "./config";
import { NotFoundError } from "./utils/errors";
import { rootRouter } from "./routes/root.route";
import { capacityRouter, healthRouter } from "./routes";
import { adminAuth } from "./middlewares/adminAuth";
import { errorMiddleware } from "./middlewares/errorMiddleware";
import { sessionQueue } from "./sessions/queue";

export const app = express();

app.disable("x-powered-by");
app.use(cors({ origin: [...config.allowedOrigins] }));

// Routes
app.use(rootRouter);
app.use(healthRouter);
app.use(capacityRouter);

// Queue Monitoring (Bull-board)
if (config.adminPassword) {
  const serverAdapter = new ExpressAdapter();
  serverAdapter.setBasePath("/admin/queues");

  createBullBoard({
    queues: [new BullMQAdapter(sessionQueue, { readOnlyMode: true })],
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
