import { NextResponse } from "next/server";

import type { StoredShareRecord } from "@/lib/constants";
import { checkRateLimit } from "@/lib/rate-limit";
import { getRedis, pingRedis, redisKey } from "@/lib/redis";
import { deleteEncryptedFile, readEncryptedFile } from "@/lib/storage";
import { isValidToken } from "@/lib/tokens";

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
    return NextResponse.json({ error: "Invalid token." }, { status: 400 });
  }

  const rateLimit = checkRateLimit(getClientIp(request));
  if (!rateLimit.allowed) {
    return NextResponse.json(
      { error: "Too many requests. Please try again later." },
      { status: 429, headers: { "Retry-After": String(rateLimit.retryAfter ?? 60) } },
    );
  }

  if (!(await pingRedis())) {
    return NextResponse.json({ error: "Storage service unavailable." }, { status: 503 });
  }

  const key = redisKey(token);
  const raw = await getRedis().get(key);
  if (!raw) {
    return NextResponse.json({ error: "Share not found or expired." }, { status: 404 });
  }

  await getRedis().del(key);

  let record: StoredShareRecord;
  try {
    record = JSON.parse(raw) as StoredShareRecord;
  } catch {
    return NextResponse.json({ error: "Corrupted share data." }, { status: 500 });
  }

  if (record.hasFile) {
    const fileBuffer = await readEncryptedFile(token);
    await deleteEncryptedFile(token);

    if (!fileBuffer) {
      return NextResponse.json({ error: "Share not found or expired." }, { status: 404 });
    }

    return NextResponse.json({
      type: "note",
      ciphertext: record.ciphertext,
      iv: record.iv,
      fileMeta: record.fileMeta,
      fileCiphertext: bufferToBase64Url(fileBuffer),
      fileIv: record.fileIv,
    });
  }

  return NextResponse.json({
    type: "note",
    ciphertext: record.ciphertext,
    iv: record.iv,
  });
}
