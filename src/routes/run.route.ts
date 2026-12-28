import { Router } from "express";
import { runController } from "../controllers/run.controller";
import { runRateLimit } from "../middlewares/runRateLimit";

export const runRouter = Router();

runRouter.post("/run", runRateLimit, runController);
