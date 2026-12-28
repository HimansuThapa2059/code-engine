import { Request, Response, NextFunction } from "express";
import { sendSuccess } from "../types/api";
import { runBodySchema } from "../schemas/body.schema";
import { runService } from "../services/run.service";
import { getClient } from "../utils/client";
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

    const job = await runService({
      ...parsed.data,
      client: getClient(req),
    });

    sendSuccess(res, job, job.cached ? 200 : 202);
  } catch (err) {
    next(err);
  }
};
