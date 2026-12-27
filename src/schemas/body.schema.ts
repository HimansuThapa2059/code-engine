import { z } from "zod";
import { languages } from "../lib/language";

export const runBodySchema = z
  .object({
    language: z
      .string()
      .trim()
      .toLowerCase()
      .min(1, "Language is required")
      .refine((lang) => Object.keys(languages).includes(lang), {
        message: "Unsupported language",
      }),
    code: z
      .string()
      .refine((code) => code.trim() !== "", "Code is required")
      .max(10_000, "Code is too long"),
  })
  .strict();
