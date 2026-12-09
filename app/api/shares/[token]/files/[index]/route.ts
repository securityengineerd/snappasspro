import { readFile } from "fs/promises";
import { timingSafeEqual } from "crypto";

import { DOWNLOAD_TICKET_HEADER } from "@/lib/constants";
import { chunkCountFor, encryptedFileBytes } from "@/lib/file-chunks";
import { jsonError } from "@/lib/http";
import { pingRedis } from "@/lib/redis";
import { readDownloadSession } from "@/lib/shares";
import { chunkFilePath } from "@/lib/storage";
import { isValidToken } from "@/lib/tokens";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

type RouteContext = {
  params: Promise<{ token: string; index: string }>;
};

function ticketsMatch(expected: string, provided: string): boolean {
  const left = Buffer.from(expected);
  const right = Buffer.from(provided);
  if (left.length === 0 || left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

export async function GET(request: Request, context: RouteContext) {
  const { token, index } = await context.params;
  if (!isValidToken(token)) return jsonError("Invalid token.", 400);
  if (!/^\d{1,4}$/.test(index)) return jsonError("File not found.", 404);

  const ticket = request.headers.get(DOWNLOAD_TICKET_HEADER) ?? "";
  if (!ticket) return jsonError("Missing download ticket.", 401);

  if (!(await pingRedis())) return jsonError("Storage service unavailable.", 503);

  const session = await readDownloadSession(token);
  if (!session || !ticketsMatch(session.ticket, ticket)) {
    return jsonError("Download ticket is invalid or expired.", 401);
  }

  const fileIndex = Number(index);
  const file = session.files[fileIndex];
  if (!file || !Number.isInteger(file.size) || file.size <= 0) {
    return jsonError("File not found.", 404);
  }

  const chunkCount = chunkCountFor(file.size);
  let nextChunk = 0;
  const stream = new ReadableStream<Uint8Array>({
    async pull(controller) {
      if (nextChunk >= chunkCount) {
        controller.close();
        return;
      }
      const current = nextChunk;
      nextChunk += 1;
      try {
        const bytes = await readFile(chunkFilePath(token, fileIndex, current));
        const copy = new Uint8Array(bytes.byteLength);
        copy.set(bytes);
        controller.enqueue(copy);
      } catch (error) {
        controller.error(error instanceof Error ? error : new Error("Failed to read file."));
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "application/octet-stream",
      "Content-Length": String(encryptedFileBytes(file.size)),
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
