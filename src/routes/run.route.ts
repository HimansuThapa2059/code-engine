import { Router } from "express";
import { runController } from "../controllers/run.controller";

export const runRouter = Router();

runRouter.post("/run", runController);
