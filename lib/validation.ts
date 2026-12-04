import { z } from "zod";

import { MAX_FILE_SIZE_BYTES, TTL_OPTIONS } from "./constants";

const allowedTtls = TTL_OPTIONS.map((option) => option.value);

const fileMetaSchema = z.object({
  name: z.string().min(1).max(255),
  mime: z.string().min(1).max(255),
  size: z.number().int().positive().max(MAX_FILE_SIZE_BYTES),
});

export const createShareSchema = z.object({
  type: z.literal("note"),
  ciphertext: z.string().min(1),
  iv: z.string().min(1),
  ttl: z.number().refine((value) => allowedTtls.includes(value as (typeof allowedTtls)[number])),
  fileMeta: fileMetaSchema.optional(),
  fileIv: z.string().min(1).optional(),
});

export type CreateShareInput = z.infer<typeof createShareSchema>;
