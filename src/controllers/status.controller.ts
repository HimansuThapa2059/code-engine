import { Request, Response, NextFunction } from "express";
import { resultCache } from "../cache/resultCache";
import { runQueue } from "../queues/run.queue";
import { NotFoundError, ValidationError } from "../utils/errors";
import { config } from "../config";
import { JobResponse, sendSuccess, StreamPacket } from "../types/api";

export const statusController = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const { hashId } = req.params;
    const isStream = req.query["stream"] === "true";

    if (!hashId || typeof hashId !== "string") {
      throw new ValidationError("A valid job ID is required");
    }

    let cached = await resultCache.get(hashId);
    if (!cached) throw new NotFoundError("JOB_NOT_FOUND", "Job not found");

    // Reconcile state: sync cache if Redis and BullMQ have diverged
    if (cached.status === "running") {
      const job = await runQueue.getJob(hashId);
      const state = await job?.getState();

      if (!job || state === "failed" || state === "completed") {
        // The job may have finished after the first read
        cached = (await resultCache.get(hashId)) ?? cached;

        if (cached.status === "running") {
          cached.status = "error";
          cached.error = {
            code: "INTERNAL_ERROR",
            message: "The job stopped before it could finish",
          };
          await resultCache.set(hashId, cached, config.cacheTTLSeconds);
        }
      }
    }

    if (!isStream) {
      sendSuccess<JobResponse>(res, { jobId: hashId, ...cached });
      return;
    }

    // Initialize NDJSON stream
    res.setHeader("Content-Type", "application/x-ndjson");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("X-Accel-Buffering", "no");
    res.setHeader("Connection", "keep-alive");
    if (res.flushHeaders) res.flushHeaders();

    const writeAndFlush = (msg: StreamPacket) => {
      res.write(JSON.stringify(msg) + "\n");
      // @ts-ignore
      if (res.flush) res.flush();
    };

    writeAndFlush({
      type: "status",
      status: cached.status,
      jobId: hashId,
      error: cached.error,
      exitCode: cached.exitCode,
    });

    // Replay buffered logs for late subscribers
    if (cached.result) {
      const lines = cached.result.split("\n");
      for (const line of lines) {
        if (line.trim()) {
          writeAndFlush({
            type: cached.status === "error" ? "stderr" : "stdout",
            text: line + "\n",
            jobId: hashId,
          });
        }
      }
    }

    if (["success", "error", "timeout"].includes(cached.status)) {
      res.end();
      return;
    }

    let unsubscribe: (() => void) | undefined;
    unsubscribe = await resultCache.subscribe(hashId, (msgData) => {
      let msg: StreamPacket;
      try {
        msg = typeof msgData === "string" ? JSON.parse(msgData) : msgData;
      } catch (e) {
        return;
      }

      writeAndFlush(msg);

      if (
        msg.type === "status" &&
        ["success", "error", "timeout"].includes(msg.status)
      ) {
        unsubscribe?.();
        res.end();
      }
    });

    // The stream may have ended while subscribing
    if (res.writableEnded || res.destroyed) unsubscribe();
    req.on("close", unsubscribe);
  } catch (err) {
    next(err);
  }
};
