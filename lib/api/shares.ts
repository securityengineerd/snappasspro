import { trackEvent } from "@/lib/analytics";
import { getEnv, getRequestCountry, type AppEnv } from "@/lib/cf";
import {
  DOWNLOAD_TICKET_HEADER,
  DOWNLOAD_WINDOW_LABEL,
  DOWNLOAD_WINDOW_SECONDS,
  MAX_FILE_COUNT,
  MAX_TOTAL_SIZE_BYTES,
} from "@/lib/constants";
import { chunkCountFor, encryptedFileBytes, expectedChunkRecordBytes } from "@/lib/file-chunks";
import { formatBytesLabel } from "@/lib/format-bytes";
import { jsonError, jsonOk } from "@/lib/http";
import { checkRateLimit } from "@/lib/rate-limit";
import { parseShareRecord } from "@/lib/share-record";
import {
  consumeShare,
  createShareRecord,
  deleteUploadingShare,
  pingShares,
  purgeShare,
  readDownloadSession,
  readShareRaw,
  replaceShareRecord,
  restoreShare,
  writeDownloadSession,
} from "@/lib/shares";
import {
  ChunkSizeError,
  chunkExistsWithSize,
  chunkObjectKey,
  deleteShareObjects,
  streamChunkedFile,
  writeExactChunk,
} from "@/lib/storage";
import { ticketsMatch } from "@/lib/tickets";
import { generateToken, isValidToken } from "@/lib/tokens";
import { createShareSchema, totalFileBytes } from "@/lib/validation";

function bindingsOrEnv(bindings?: AppEnv): AppEnv {
  return bindings ?? getEnv();
}

function parseSlot(value: string, maxExclusive: number): number | null {
  if (!/^\d{1,4}$/.test(value)) return null;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 0 || parsed >= maxExclusive) return null;
  return parsed;
}

export async function handleCreateShare(request: Request, bindings?: AppEnv): Promise<Response> {
  const env = bindingsOrEnv(bindings);
  if (!(await pingShares(env))) {
    return jsonError("Storage service unavailable.", 503);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError("Invalid request.", 400);
  }

  const declaredFiles =
    body && typeof body === "object" && "files" in body
      ? (body as { files?: unknown }).files
      : undefined;
  if (declaredFiles !== undefined && !Array.isArray(declaredFiles)) {
    return jsonError("Invalid share payload.", 400);
  }
  const fileList = Array.isArray(declaredFiles) ? declaredFiles : [];
  if (fileList.length > MAX_FILE_COUNT) {
    return jsonError(`You can attach up to ${MAX_FILE_COUNT} files.`, 400);
  }
  let declaredTotal = 0;
  for (const file of fileList) {
    const size =
      file && typeof file === "object" && typeof (file as { size?: unknown }).size === "number"
        ? (file as { size: number }).size
        : 0;
    declaredTotal += size;
    if (size > MAX_TOTAL_SIZE_BYTES || declaredTotal > MAX_TOTAL_SIZE_BYTES) {
      return jsonError(
        `Files exceed the ${formatBytesLabel(MAX_TOTAL_SIZE_BYTES)} total limit.`,
        400,
      );
    }
  }

  const parsed = createShareSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError("Invalid share payload.", 400);
  }

  const { type, ciphertext, iv, ttl } = parsed.data;
  const files = parsed.data.files ?? [];
  if (files.length > 0 && totalFileBytes(files) > MAX_TOTAL_SIZE_BYTES) {
    return jsonError(
      `Files exceed the ${formatBytesLabel(MAX_TOTAL_SIZE_BYTES)} total limit.`,
      400,
    );
  }

  const token = generateToken();
  const record =
    files.length > 0
      ? {
          type,
          ciphertext,
          iv,
          status: "uploading" as const,
          files: files.map((file) => ({ size: file.size })),
        }
      : { type, ciphertext, iv };

  try {
    const created = await createShareRecord(env, token, record, ttl);
    if (!created) {
      return jsonError("Failed to store share.", 500);
    }
  } catch {
    return jsonError("Failed to store share.", 500);
  }

  trackEvent(env, {
    event: "share_created",
    shareType: files.length > 0 ? "file" : "text",
    ttlSeconds: ttl,
    fileCount: files.length,
    totalBytes: files.length > 0 ? totalFileBytes(files) : 0,
    country: getRequestCountry(request),
  });

  return jsonOk({
    token,
    expiresIn: ttl,
    downloadWindow: files.length > 0 ? DOWNLOAD_WINDOW_LABEL : undefined,
  });
}

export async function handleDiscardShare(token: string, bindings?: AppEnv): Promise<Response> {
  const env = bindingsOrEnv(bindings);
  if (!isValidToken(token)) {
    return jsonError("Invalid token.", 400);
  }
  if (!(await pingShares(env))) {
    return jsonError("Storage service unavailable.", 503);
  }

  const deleted = await deleteUploadingShare(env, token);
  if (!deleted) {
    return jsonError("This share can no longer be discarded.", 409);
  }

  await deleteShareObjects(env.SHARES_BUCKET, token);
  await purgeShare(env, token);
  return jsonOk({ deleted: true });
}

export async function handleCompleteShare(
  request: Request,
  token: string,
  bindings?: AppEnv,
): Promise<Response> {
  const env = bindingsOrEnv(bindings);
  if (!isValidToken(token)) {
    return jsonError("Invalid token.", 400);
  }
  if (!(await pingShares(env))) {
    return jsonError("Storage service unavailable.", 503);
  }

  const raw = await readShareRaw(env, token);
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
    const chunks = chunkCountFor(file.size);
    for (let chunkIndex = 0; chunkIndex < chunks; chunkIndex += 1) {
      const present = await chunkExistsWithSize(
        env.SHARES_BUCKET,
        chunkObjectKey(token, fileIndex, chunkIndex),
        expectedChunkRecordBytes(file.size, chunkIndex),
      );
      if (!present) return jsonError("Upload is incomplete.", 400);
    }
  }

  const ttlMs = await replaceShareRecord(env, token, raw, { ...record, status: "ready" });
  if (ttlMs === null) {
    return jsonError("Share not found or expired.", 404);
  }

  trackEvent(env, {
    event: "share_completed",
    shareType: "file",
    ttlSeconds: Math.ceil(ttlMs / 1000),
    fileCount: record.files.length,
    totalBytes: record.files.reduce((sum, file) => sum + file.size, 0),
    country: getRequestCountry(request),
  });

  return jsonOk({ ready: true });
}

export async function handleRevealShare(
  request: Request,
  token: string,
  bindings?: AppEnv,
): Promise<Response> {
  const env = bindingsOrEnv(bindings);
  if (!isValidToken(token)) {
    return jsonError("Invalid token.", 400);
  }

  const rateLimit = await checkRateLimit(env, getClientKey(request));
  if (!rateLimit.allowed) {
    return Response.json(
      { error: "Too many requests. Please try again later." },
      {
        status: 429,
        headers: {
          "Retry-After": String(rateLimit.retryAfter ?? 60),
          "Cache-Control": "no-store",
        },
      },
    );
  }

  if (!(await pingShares(env))) {
    return jsonError("Storage service unavailable.", 503);
  }

  const consumed = await consumeShare(env, token);
  if (consumed.status === "corrupt") {
    return jsonError("Corrupted share data.", 500);
  }
  if (consumed.status !== "consumed") {
    return jsonError("Share not found or expired.", 404);
  }

  const { record, raw } = consumed;
  if (!record.ciphertext) {
    return jsonError("Corrupted share data.", 500);
  }

  if (record.files && record.files.length > 0) {
    const ticket = generateToken();
    try {
      await writeDownloadSession(
        env,
        token,
        { ticket, files: record.files },
        DOWNLOAD_WINDOW_SECONDS,
      );
    } catch {
      await restoreShare(env, token, raw, DOWNLOAD_WINDOW_SECONDS).catch(() => undefined);
      return jsonError("Failed to open share.", 500);
    }

    trackEvent(env, {
      event: "share_revealed",
      shareType: "file",
      fileCount: record.files.length,
      totalBytes: record.files.reduce((sum, file) => sum + file.size, 0),
      country: getRequestCountry(request),
    });

    return jsonOk({
      type: "note",
      ciphertext: record.ciphertext,
      iv: record.iv,
      files: record.files.map((file, index) => ({ index, size: file.size })),
      downloadTicket: ticket,
    });
  }

  await deleteShareObjects(env.SHARES_BUCKET, token).catch(() => undefined);
  await purgeShare(env, token).catch(() => undefined);

  trackEvent(env, {
    event: "share_revealed",
    shareType: "text",
    fileCount: 0,
    totalBytes: 0,
    country: getRequestCountry(request),
  });

  return jsonOk({
    type: "note",
    ciphertext: record.ciphertext,
    iv: record.iv,
  });
}

export async function handleUploadChunk(
  request: Request,
  token: string,
  index: string,
  chunk: string,
  bindings?: AppEnv,
): Promise<Response> {
  const env = bindingsOrEnv(bindings);
  if (!isValidToken(token)) return jsonError("Invalid token.", 400);

  const fileIndex = parseSlot(index, 10);
  const chunkIndex = parseSlot(chunk, 10_000);
  if (fileIndex === null || chunkIndex === null) {
    return jsonError("Invalid chunk upload.", 400);
  }
  if (!request.body) return jsonError("Invalid chunk upload.", 400);

  if (!(await pingShares(env))) return jsonError("Storage service unavailable.", 503);

  const raw = await readShareRaw(env, token);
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
    await writeExactChunk(
      env.SHARES_BUCKET,
      chunkObjectKey(token, fileIndex, chunkIndex),
      request.body,
      expectedBytes,
    );
  } catch (error) {
    if (error instanceof ChunkSizeError) {
      return jsonError("Chunk size does not match the declared file.", 400);
    }
    return jsonError("Failed to store chunk.", 500);
  }

  return jsonOk({ stored: true });
}

export async function handleDownloadFile(
  request: Request,
  token: string,
  index: string,
  bindings?: AppEnv,
): Promise<Response> {
  const env = bindingsOrEnv(bindings);
  if (!isValidToken(token)) return jsonError("Invalid token.", 400);
  if (!/^\d{1,4}$/.test(index)) return jsonError("File not found.", 404);

  const ticket = request.headers.get(DOWNLOAD_TICKET_HEADER) ?? "";
  if (!ticket) return jsonError("Missing download ticket.", 401);

  if (!(await pingShares(env))) return jsonError("Storage service unavailable.", 503);

  const session = await readDownloadSession(env, token);
  if (!session || !(await ticketsMatch(session.ticket, ticket))) {
    return jsonError("Download ticket is invalid or expired.", 401);
  }

  const fileIndex = Number(index);
  const file = session.files[fileIndex];
  if (!file || !Number.isInteger(file.size) || file.size <= 0) {
    return jsonError("File not found.", 404);
  }

  const chunkCount = chunkCountFor(file.size);
  const stream = streamChunkedFile(env.SHARES_BUCKET, token, fileIndex, chunkCount);

  trackEvent(env, {
    event: "file_downloaded",
    shareType: "file",
    fileCount: session.files.length,
    totalBytes: file.size,
    country: getRequestCountry(request),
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

function getClientKey(request: Request): string {
  const connecting = request.headers.get("cf-connecting-ip")?.trim();
  if (connecting) return connecting;
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0]?.trim() || "unknown";
  return "unknown";
}
