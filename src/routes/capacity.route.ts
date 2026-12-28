import { Router } from "express";
import { getCapacity } from "../sessions/queue";
import { sendSuccess } from "../types/api";

export const capacityRouter = Router();

capacityRouter.get("/capacity", async (_req, res) => {
  res.setHeader("Cache-Control", "no-store");
  sendSuccess(res, await getCapacity());
});
