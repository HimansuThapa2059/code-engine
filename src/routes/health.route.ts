import { Router } from "express";

export const healthRouter = Router();

healthRouter.get("/health/live", (_req, res) => {
  res.json({ status: "alive" });
});

healthRouter.get("/health/ready", (_req, res) => {
  res.json({ status: "ready" });
});
