import express from "express";
import cors from "cors";
import { ExpressAdapter } from "@bull-board/express";
import { createBullBoard } from "@bull-board/api";
import { BullMQAdapter } from "@bull-board/api/bullMQAdapter";

import { config } from "./config";
import { sendError } from "./types/api";
import { rootRouter } from "./routes/root.route";
import { healthRouter, runRouter, statusRouter } from "./routes";
import { adminAuth } from "./middlewares/adminAuth";
import { errorMiddleware } from "./middlewares/errorMiddleware";
import { runQueue } from "./queues/run.queue";

export const app = express();

app.use(cors());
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
app.use((_req, res) => sendError(res, "Not found", 404));
app.use(errorMiddleware);
