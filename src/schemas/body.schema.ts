import { z } from "zod";

export const runBodySchema = z
  .object({
    language: z.string().min(1, "Language is required"),
    code: z.string().min(1, "Code is required"),
  })
  .strict();
