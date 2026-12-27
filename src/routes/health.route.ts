import { Router } from "express";
import { isRedisReady } from "../cache/resultCache";

export const healthRouter = Router();

healthRouter.get("/health/live", (_req, res) => {
  res.json({ status: "alive" });
});

healthRouter.get("/health/ready", async (_req, res) => {
  const ready = await isRedisReady();
  res.status(ready ? 200 : 503).json({ status: ready ? "ready" : "not ready" });
});
