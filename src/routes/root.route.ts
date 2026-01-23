import { Router } from "express";

export const rootRouter = Router();

rootRouter.get("/", (_req, res) => {
  res.json("Welcome to Codes Engine API 👋");
});
