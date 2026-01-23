import { Request, Response, NextFunction } from "express";
import { handleResponse } from "../utils/responseHandler";
import { runBodySchema } from "../schemas/body.schema";
import { runService } from "../services/run.service";
import { ValidationError } from "../utils/errors";
import z from "zod";

export const runController = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const parsed = runBodySchema.safeParse(req.body);

    if (!parsed.success) {
      throw new ValidationError(
        "Request body validation failed",
        z.flattenError(parsed.error),
      );
    }

    const job = await runService(parsed.data);

    if (job.cached) {
      handleResponse(res, 200, "Result served from cache.", job);
    } else if (job.status === "queued" || job.status === "running") {
      handleResponse(res, 202, "Job is currently in progress.", job);
    } else {
      handleResponse(res, 200, "Execution finished.", job);
    }
  } catch (err) {
    next(err);
  }
};
