import { z } from "zod";
import { languages } from "../lib/language";

export const runBodySchema = z
  .object({
    language: z
      .string()
      .trim()
      .min(1, "Language is required")
      .refine((lang) => Object.keys(languages).includes(lang.toLowerCase()), {
        message: "Unsupported language",
      }),
    code: z
      .string()
      .trim()
      .min(1, "Code is required")
      .max(10_000, "Code is too long"),
  })
  .strict();
