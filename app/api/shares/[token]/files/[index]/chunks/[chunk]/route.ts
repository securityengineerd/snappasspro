import { jsonError, jsonOk } from "@/lib/http";
import { pingRedis } from "@/lib/redis";
import { parseShareRecord, readShareRaw } from "@/lib/shares";
import { ChunkSizeError, chunkFilePath, writeExactStream } from "@/lib/storage";
import { isValidToken } from "@/lib/tokens";
import { chunkCountFor, expectedChunkRecordBytes } from "@/lib/file-chunks";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

type RouteContext = {
  params: Promise<{ token: string; index: string; chunk: string }>;
};

function parseSlot(value: string, maxExclusive: number): number | null {
  if (!/^\d{1,4}$/.test(value)) return null;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 0 || parsed >= maxExclusive) return null;
  return parsed;
}

export async function PUT(request: Request, context: RouteContext) {
  const { token, index, chunk } = await context.params;
  if (!isValidToken(token)) return jsonError("Invalid token.", 400);

  const fileIndex = parseSlot(index, 10);
  const chunkIndex = parseSlot(chunk, 10_000);
  if (fileIndex === null || chunkIndex === null) {
    return jsonError("Invalid chunk upload.", 400);
  }
  if (!request.body) return jsonError("Invalid chunk upload.", 400);

  if (!(await pingRedis())) return jsonError("Storage service unavailable.", 503);

  const raw = await readShareRaw(token);
  if (!raw) return jsonError("Share not found or expired.", 404);

  const record = parseShareRecord(raw);
  if (!record || record.status !== "uploading" || !record.files) {
    return jsonError("This upload is no longer accepting files.", 409);
  }

  const file = record.files[fileIndex];
  if (!file) return jsonError("Invalid chunk upload.", 400);

  const expectedChunks = chunkCountFor(file.size);
  if (chunkIndex >= expectedChunks) return jsonError("Invalid chunk upload.", 400);

  const expectedBytes = expectedChunkRecordBytes(file.size, chunkIndex);
  try {
    await writeExactStream(chunkFilePath(token, fileIndex, chunkIndex), request.body, expectedBytes);
  } catch (error) {
    if (error instanceof ChunkSizeError) {
      return jsonError("Chunk size does not match the declared file.", 400);
    }
    return jsonError("Failed to store chunk.", 500);
  }

  return jsonOk({ stored: true });
}
