import { stat } from "fs/promises";

import { jsonError, jsonOk } from "@/lib/http";
import { pingRedis } from "@/lib/redis";
import { parseShareRecord, readShareRaw, replaceShareRecord } from "@/lib/shares";
import { chunkFilePath, sweepExpiredStorage, writeShareManifest } from "@/lib/storage";
import { isValidToken } from "@/lib/tokens";
import { chunkCountFor, expectedChunkRecordBytes } from "@/lib/file-chunks";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteContext = {
  params: Promise<{ token: string }>;
};

export async function POST(_request: Request, context: RouteContext) {
  const { token } = await context.params;
  if (!isValidToken(token)) {
    return jsonError("Invalid token.", 400);
  }
  if (!(await pingRedis())) {
    return jsonError("Storage service unavailable.", 503);
  }

  void sweepExpiredStorage();

  const raw = await readShareRaw(token);
  if (!raw) return jsonError("Share not found or expired.", 404);

  const record = parseShareRecord(raw);
  if (!record) return jsonError("Corrupted share data.", 500);
  if (record.status === "ready") return jsonOk({ ready: true });
  if (record.status !== "uploading" || !record.files?.length) {
    return jsonError("This upload is no longer accepting files.", 409);
  }

  for (let fileIndex = 0; fileIndex < record.files.length; fileIndex += 1) {
    const file = record.files[fileIndex];
    if (!file) return jsonError("Upload is incomplete.", 400);
    const chunkCount = chunkCountFor(file.size);
    for (let chunkIndex = 0; chunkIndex < chunkCount; chunkIndex += 1) {
      try {
        const fileStat = await stat(chunkFilePath(token, fileIndex, chunkIndex));
        if (fileStat.size !== expectedChunkRecordBytes(file.size, chunkIndex)) {
          return jsonError("Upload is incomplete.", 400);
        }
      } catch {
        return jsonError("Upload is incomplete.", 400);
      }
    }
  }

  const ttlMs = await replaceShareRecord(token, raw, { ...record, status: "ready" });
  if (ttlMs === null) {
    return jsonError("Share not found or expired.", 404);
  }

  await writeShareManifest(token, Date.now() + ttlMs);
  return jsonOk({ ready: true });
}
