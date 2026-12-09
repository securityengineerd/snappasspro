import { z } from "zod";

import { MAX_FILE_COUNT, MAX_TOTAL_SIZE_BYTES, TTL_OPTIONS } from "./constants";

const allowedTtls = TTL_OPTIONS.map((option) => option.value);

const fileSizeSchema = z.object({
  size: z.number().int().positive().max(MAX_TOTAL_SIZE_BYTES),
});

export const createShareSchema = z.object({
  type: z.literal("note"),
  ciphertext: z.string().min(1).max(2_000_000),
  iv: z.string().min(1).max(128),
  ttl: z.number().refine((value) => allowedTtls.includes(value as (typeof allowedTtls)[number])),
  files: z.array(fileSizeSchema).max(MAX_FILE_COUNT).optional(),
});

export type CreateShareInput = z.infer<typeof createShareSchema>;

export function totalFileBytes(files: { size: number }[]): number {
  return files.reduce((sum, file) => sum + file.size, 0);
}
