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
    const jobId = req.params["jobId"];
    if (!jobId) {
      throw new ValidationError("Job ID is required", null);
    }

    const hash = await resultCache.getHashByJobId(jobId);
    if (!hash) {
      throw new NotFoundError("Job not found or expired");
    }

    const cached = await resultCache.getByHash(hash);
    if (!cached) {
      throw new NotFoundError("Job result expired");
    }

    handleResponse(res, 200, "Job status fetched", cached);
  } catch (err) {
    next(err);
  }
};
