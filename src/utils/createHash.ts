import { createHash as nodeCreateHash } from "node:crypto";

export const hashCode = (language: string, code: string): string => {
  return nodeCreateHash("sha256").update(`${language}-${code}`).digest("hex");
};
