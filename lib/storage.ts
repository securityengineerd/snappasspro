import { open, mkdir, readdir, readFile, rename, rm, writeFile } from "fs/promises";
import path from "path";
import { randomUUID } from "crypto";

import { MAX_FILE_COUNT, TOKEN_PATTERN } from "./constants";
import { downloadKey, getRedis, redisKey } from "./redis";

function getStorageDir(): string {
  return process.env.STORAGE_DIR ?? "storage";
}

export class ChunkSizeError extends Error {
  constructor() {
    super("Chunk size does not match the declared file.");
    this.name = "ChunkSizeError";
  }
}

function assertSafeToken(token: string): void {
  if (!TOKEN_PATTERN.test(token)) {
    throw new Error("Invalid token.");
  }
}

export function shareDirectory(token: string): string {
  assertSafeToken(token);
  return path.join(getStorageDir(), token);
}

function legacyFilePath(token: string): string {
  assertSafeToken(token);
  return path.join(getStorageDir(), token);
}

export function chunkFilePath(token: string, fileIndex: number, chunkIndex: number): string {
  assertSafeToken(token);
  if (!Number.isInteger(fileIndex) || fileIndex < 0 || fileIndex >= MAX_FILE_COUNT) {
    throw new Error("Invalid file index.");
  }
  if (!Number.isInteger(chunkIndex) || chunkIndex < 0 || chunkIndex > 10_000) {
    throw new Error("Invalid chunk index.");
  }
  return path.join(shareDirectory(token), String(fileIndex), `${chunkIndex}.bin`);
}

export async function writeShareManifest(token: string, expiresAt: number): Promise<void> {
  const directory = shareDirectory(token);
  await mkdir(directory, { recursive: true, mode: 0o700 });
  await writeFile(path.join(directory, "manifest.json"), JSON.stringify({ expiresAt }), {
    mode: 0o600,
  });
}

export async function writeExactStream(
  destination: string,
  body: ReadableStream<Uint8Array>,
  expectedBytes: number,
): Promise<void> {
  await mkdir(path.dirname(destination), { recursive: true, mode: 0o700 });
  const temporary = `${destination}.${randomUUID()}.partial`;
  const handle = await open(temporary, "w", 0o600);
  const reader = body.getReader();
  let written = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value || value.byteLength === 0) continue;
      if (written + value.byteLength > expectedBytes) {
        throw new ChunkSizeError();
      }
      let offset = 0;
      while (offset < value.byteLength) {
        const { bytesWritten } = await handle.write(value, offset, value.byteLength - offset);
        if (bytesWritten <= 0) throw new Error("Failed to write chunk.");
        offset += bytesWritten;
      }
      written += value.byteLength;
    }
    if (written !== expectedBytes) throw new ChunkSizeError();
  } catch (error) {
    await handle.close();
    await rm(temporary, { force: true });
    await reader.cancel().catch(() => undefined);
    throw error;
  }

  await handle.close();
  try {
    await rename(temporary, destination);
  } catch (error) {
    await rm(temporary, { force: true });
    throw error;
  }
}

export async function writeEncryptedFile(token: string, data: Buffer): Promise<void> {
  await mkdir(getStorageDir(), { recursive: true, mode: 0o700 });
  await writeFile(legacyFilePath(token), data, { mode: 0o600 });
}

export async function readEncryptedFile(token: string): Promise<Buffer | null> {
  try {
    return await readFile(legacyFilePath(token));
  } catch {
    return null;
  }
}

export async function deleteEncryptedFile(token: string): Promise<void> {
  try {
    await rm(legacyFilePath(token), { force: true });
  } catch {
    // Best-effort cleanup.
  }
}

export async function deleteShareStorage(token: string): Promise<void> {
  try {
    assertSafeToken(token);
  } catch {
    return;
  }
  await rm(path.join(getStorageDir(), token), { recursive: true, force: true });
}

let lastSweepAt = 0;

export async function sweepExpiredStorage(): Promise<void> {
  const now = Date.now();
  if (now - lastSweepAt < 60_000) return;
  lastSweepAt = now;

  let entries;
  try {
    entries = await readdir(getStorageDir(), { withFileTypes: true });
  } catch {
    return;
  }

  const redis = getRedis();
  for (const entry of entries) {
    if (!TOKEN_PATTERN.test(entry.name)) continue;
    try {
      const shareExists = (await redis.exists(redisKey(entry.name))) === 1;
      const downloadExists = (await redis.exists(downloadKey(entry.name))) === 1;
      if (shareExists || downloadExists) continue;

      if (entry.isDirectory()) {
        const manifest = await readManifestExpiry(entry.name);
        if (manifest !== null && manifest > now) continue;
      }

      await rm(path.join(getStorageDir(), entry.name), { recursive: true, force: true });
    } catch {
      // Keep sweeping the rest of the directory.
    }
  }
}

async function readManifestExpiry(token: string): Promise<number | null> {
  try {
    const raw = await readFile(path.join(shareDirectory(token), "manifest.json"), "utf8");
    const parsed = JSON.parse(raw) as { expiresAt?: unknown };
    return typeof parsed.expiresAt === "number" ? parsed.expiresAt : null;
  } catch {
    return null;
  }
}
