import { Request, Response, NextFunction } from "express";
import { handleResponse } from "../utils/responseHandler";
import { resultCache } from "../cache/resultCache";
import { NotFoundError, ValidationError } from "../utils/errors";

export const statusController = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const { hashId } = req.params;

    if (!hashId || typeof hashId !== "string") {
      throw new ValidationError("Valid Hash is required", null);
    }

    const cached = await resultCache.get(hashId);
    if (!cached) {
      throw new NotFoundError("Job not found or expired");
    }

    handleResponse(res, 200, "Code status fetched", {
      ...cached,
      jobId: hashId,
    });
  } catch (err) {
    next(err);
  }
};
