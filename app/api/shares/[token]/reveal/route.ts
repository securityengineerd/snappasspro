import { NextResponse } from "next/server";

import { DOWNLOAD_WINDOW_SECONDS } from "@/lib/constants";
import { jsonError, jsonOk } from "@/lib/http";
import { checkRateLimit } from "@/lib/rate-limit";
import { pingRedis } from "@/lib/redis";
import { consumeShare, restoreShare, writeDownloadSession } from "@/lib/shares";
import { deleteEncryptedFile, readEncryptedFile, sweepExpiredStorage, writeShareManifest } from "@/lib/storage";
import { generateToken, isValidToken } from "@/lib/tokens";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteContext = {
  params: Promise<{ token: string }>;
};

function bufferToBase64Url(buffer: Buffer): string {
  return buffer.toString("base64url");
}

function getClientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0]?.trim() ?? "unknown";
  return "unknown";
}

export async function POST(request: Request, context: RouteContext) {
  const { token } = await context.params;

  if (!isValidToken(token)) {
    return jsonError("Invalid token.", 400);
  }

  const rateLimit = checkRateLimit(getClientIp(request));
  if (!rateLimit.allowed) {
    return NextResponse.json(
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

  if (!(await pingRedis())) {
    return jsonError("Storage service unavailable.", 503);
  }

  void sweepExpiredStorage();

  const consumed = await consumeShare(token);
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

  if (record.hasFile && record.fileIv && !record.files?.length) {
    const fileBuffer = await readEncryptedFile(token);
    await deleteEncryptedFile(token);
    if (!fileBuffer) {
      return jsonError("Share not found or expired.", 404);
    }

    return jsonOk({
      type: "note",
      ciphertext: record.ciphertext,
      iv: record.iv,
      fileMeta: record.fileMeta,
      fileCiphertext: bufferToBase64Url(fileBuffer),
      fileIv: record.fileIv,
    });
  }

  if (record.files && record.files.length > 0) {
    const ticket = generateToken();
    try {
      await writeDownloadSession(
        token,
        { ticket, files: record.files },
        DOWNLOAD_WINDOW_SECONDS,
      );
      await writeShareManifest(token, Date.now() + DOWNLOAD_WINDOW_SECONDS * 1000);
    } catch {
      await restoreShare(token, raw, DOWNLOAD_WINDOW_SECONDS).catch(() => undefined);
      return jsonError("Failed to open share.", 500);
    }

    return jsonOk({
      type: "note",
      ciphertext: record.ciphertext,
      iv: record.iv,
      files: record.files.map((file, index) => ({ index, size: file.size })),
      downloadTicket: ticket,
    });
  }

  return jsonOk({
    type: "note",
    ciphertext: record.ciphertext,
    iv: record.iv,
  });
}
