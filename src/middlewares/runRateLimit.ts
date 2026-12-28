import { NextFunction, Request, Response } from "express";
import { redis } from "../cache/resultCache";
import { config } from "../config";
import { getClient } from "../utils/client";
import { RateLimitError } from "../utils/errors";

const WINDOW_SECONDS = 60;

export const runRateLimit = async (
  req: Request,
  _res: Response,
  next: NextFunction,
): Promise<void> => {
  const key = `rate:run:${getClient(req)}`;

  const replies = await redis
    .multi()
    .set(key, 0, "EX", WINDOW_SECONDS, "NX")
    .incr(key)
    .ttl(key)
    .exec();
  const [, runs, secondsLeft] = (replies ?? []).map(([, value]) =>
    Number(value),
  );

  if (runs !== undefined && runs > config.maxRunsPerMinute) {
    throw new RateLimitError(Math.max(1, secondsLeft ?? WINDOW_SECONDS));
  }
  next();
};
