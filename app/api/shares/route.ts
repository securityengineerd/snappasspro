import { DOWNLOAD_WINDOW_LABEL, MAX_FILE_COUNT, MAX_TOTAL_SIZE_BYTES } from "@/lib/constants";
import { formatBytesLabel } from "@/lib/format-bytes";
import { jsonError, jsonOk } from "@/lib/http";
import { getRedis, pingRedis, redisKey } from "@/lib/redis";
import { sweepExpiredStorage, writeShareManifest } from "@/lib/storage";
import { generateToken } from "@/lib/tokens";
import { createShareSchema, totalFileBytes } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (!(await pingRedis())) {
    return jsonError("Storage service unavailable.", 503);
  }

  void sweepExpiredStorage();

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
  const record = JSON.stringify(
    files.length > 0
      ? { type, ciphertext, iv, status: "uploading", files: files.map((file) => ({ size: file.size })) }
      : { type, ciphertext, iv },
  );

  try {
    await getRedis().setex(redisKey(token), ttl, record);
    if (files.length > 0) {
      await writeShareManifest(token, Date.now() + ttl * 1000);
    }
  } catch {
    await getRedis().del(redisKey(token));
    return jsonError("Failed to store share.", 500);
  }

  return jsonOk({
    token,
    expiresIn: ttl,
    downloadWindow: files.length > 0 ? DOWNLOAD_WINDOW_LABEL : undefined,
  });
}
