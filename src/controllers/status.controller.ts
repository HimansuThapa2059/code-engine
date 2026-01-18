import { Request, Response, NextFunction } from "express";
import { resultCache } from "../cache/resultCache";
import { runQueue } from "../queues/run.queue";
import { handleResponse } from "../utils/responseHandler";
import { NotFoundError, ValidationError } from "../utils/errors";
import { config } from "../config";

export const statusController = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const { hashId } = req.params;
    const isStream = req.query["stream"] === "true";

    if (!hashId || typeof hashId !== "string") {
      throw new ValidationError("Valid Hash ID is required", null);
    }

    let cached = await resultCache.get(hashId);
    if (!cached) throw new NotFoundError("Job not found");

    if (cached.status === "running") {
      const job = await runQueue.getJob(hashId);
      const state = await job?.getState();

      if (!job || state === "failed" || state === "completed") {
        cached.status = state === "completed" ? "success" : "error";
        await resultCache.set(hashId, cached, config.cacheTTLSeconds);
      }
    }

    if (!isStream) {
      handleResponse(res, 200, "Fetched", { ...cached, jobId: hashId });
      return;
    }

    res.setHeader("Content-Type", "application/x-ndjson");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("X-Accel-Buffering", "no");
    res.setHeader("Connection", "keep-alive");
    res.flushHeaders();

    const writeAndFlush = async (msg: any) => {
      res.write(JSON.stringify(msg) + "\n");
      // @ts-ignore
      if (res.flush) res.flush();
      await new Promise((r) => setTimeout(r, 15));
    };

    await writeAndFlush({
      type: "status",
      status: cached.status,
      jobId: hashId,
    });
    if (cached.result) {
      for (const line of cached.result.split("\n")) {
        if (line) await writeAndFlush({ type: "stdout", text: line + "\n" });
      }
    }

    if (["success", "error", "timeout"].includes(cached.status)) {
      res.end();
      return;
    }

    const unsubscribe = await resultCache.subscribe(hashId, async (msgStr) => {
      const msg = JSON.parse(msgStr);
      await writeAndFlush(msg);
      if (
        msg.type === "status" &&
        ["success", "error", "timeout"].includes(msg.status)
      ) {
        unsubscribe();
        res.end();
      }
    });

    req.on("close", () => unsubscribe());
  } catch (err) {
    next(err);
  }
};
