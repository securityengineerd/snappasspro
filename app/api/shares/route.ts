import { NextResponse } from "next/server";

import { MAX_FILE_SIZE_BYTES } from "@/lib/constants";
import { getRedis, pingRedis, redisKey } from "@/lib/redis";
import { writeEncryptedFile } from "@/lib/storage";
import { generateToken } from "@/lib/tokens";
import { createShareSchema } from "@/lib/validation";

export async function POST(request: Request) {
  if (!(await pingRedis())) {
    return NextResponse.json({ error: "Storage service unavailable." }, { status: 503 });
  }

  const contentType = request.headers.get("content-type") ?? "";

  try {
    if (contentType.includes("multipart/form-data")) {
      return handleMultipartCreate(request);
    }
    return handleJsonCreate(request);
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }
}

async function handleJsonCreate(request: Request) {
  const body = await request.json();
  const parsed = createShareSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid share payload." }, { status: 400 });
  }

  const { type, ciphertext, iv, ttl } = parsed.data;

  const token = generateToken();
  const record = JSON.stringify({ type, ciphertext, iv });
  await getRedis().setex(redisKey(token), ttl, record);

  return NextResponse.json({ token, expiresIn: ttl });
}

async function handleMultipartCreate(request: Request) {
  const formData = await request.formData();
  const type = String(formData.get("type") ?? "");
  const ciphertext = String(formData.get("ciphertext") ?? "");
  const iv = String(formData.get("iv") ?? "");
  const fileIv = String(formData.get("fileIv") ?? "");
  const ttl = Number(formData.get("ttl"));
  const fileMetaRaw = String(formData.get("fileMeta") ?? "");
  const encryptedBlob = formData.get("encryptedBlob");

  if (type !== "note" || !(encryptedBlob instanceof Blob) || !fileIv) {
    return NextResponse.json({ error: "Invalid file upload." }, { status: 400 });
  }

  let fileMeta;
  try {
    fileMeta = JSON.parse(fileMetaRaw);
  } catch {
    return NextResponse.json({ error: "Invalid file metadata." }, { status: 400 });
  }

  const parsed = createShareSchema.safeParse({
    type,
    ciphertext,
    iv,
    ttl,
    fileMeta,
    fileIv,
  });

  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid file share payload." }, { status: 400 });
  }

  if (encryptedBlob.size > MAX_FILE_SIZE_BYTES) {
    return NextResponse.json(
      { error: `File exceeds maximum size of ${MAX_FILE_SIZE_BYTES} bytes.` },
      { status: 400 },
    );
  }

  const token = generateToken();
  const buffer = Buffer.from(await encryptedBlob.arrayBuffer());
  await writeEncryptedFile(token, buffer);

  const record = JSON.stringify({
    type: "note",
    ciphertext,
    iv,
    fileMeta,
    fileIv,
    hasFile: true,
  });
  await getRedis().setex(redisKey(token), ttl, record);

  return NextResponse.json({ token, expiresIn: ttl });
}
