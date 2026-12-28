import { Request, Response, NextFunction } from "express";
import { getJobResult, streamJob } from "../services/status.service";
import { JobResponse, sendSuccess } from "../types/api";
import { NotFoundError, ValidationError } from "../utils/errors";

export const statusController = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const { hashId } = req.params;

    if (!hashId || typeof hashId !== "string") {
      throw new ValidationError("A valid job ID is required");
    }

    const result = await getJobResult(hashId);
    if (!result) throw new NotFoundError("JOB_NOT_FOUND", "Job not found");

    if (req.query["stream"] !== "true") {
      sendSuccess<JobResponse>(res, { jobId: hashId, ...result });
      return;
    }

    // Initialize NDJSON stream
    res.setHeader("Content-Type", "application/x-ndjson");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("X-Accel-Buffering", "no");
    res.setHeader("Connection", "keep-alive");
    res.flushHeaders();

    const disconnected = new AbortController();
    res.on("close", () => disconnected.abort());

    await streamJob(
      hashId,
      (packet) => res.write(JSON.stringify(packet) + "\n"),
      disconnected.signal,
    );
    res.end();
  } catch (err) {
    next(err);
  }
};
