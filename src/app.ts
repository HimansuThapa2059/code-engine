import express from "express";
import cors from "cors";
import { config } from "./config";
import { sendError } from "./types/api";
import { rootRouter } from "./routes/root.route";
import { healthRouter, runRouter, statusRouter } from "./routes";
import { errorMiddleware } from "./middlewares/errorMiddleware";
import { ExpressAdapter } from "@bull-board/express";
import { createBullBoard } from "@bull-board/api";
import { BullMQAdapter } from "@bull-board/api/bullMQAdapter";
import { runQueue } from "./queues/run.queue";

export const app = express();

app.use(cors());
app.use(
  express.json({
    limit: config.maxCodeSizeBytes,
  }),
);

app.use(rootRouter);
app.use(healthRouter);
app.use(runRouter);
app.use(statusRouter);

const serverAdapter = new ExpressAdapter();
createBullBoard({
  queues: [new BullMQAdapter(runQueue)],
  serverAdapter,
});

serverAdapter.setBasePath("/admin/queues");
app.use("/admin/queues", serverAdapter.getRouter());

app.use((_req, res) => sendError(res, "Not found", 404));

app.use(errorMiddleware);
