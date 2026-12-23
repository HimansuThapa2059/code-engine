import { createHash, timingSafeEqual } from "crypto";
import { NextFunction, Request, Response } from "express";
import { UnauthorizedError } from "../utils/errors";

const sha256 = (value: string) => createHash("sha256").update(value).digest();

export const adminAuth = (username: string, password: string) => {
  const expected = sha256(
    `Basic ${Buffer.from(`${username}:${password}`).toString("base64")}`,
  );

  return (req: Request, res: Response, next: NextFunction) => {
    const provided = sha256(req.headers.authorization ?? "");

    if (timingSafeEqual(provided, expected)) {
      next();
      return;
    }

    res.setHeader("WWW-Authenticate", 'Basic realm="Code Engine"');
    next(new UnauthorizedError());
  };
};
