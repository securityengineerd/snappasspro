import { mkdir, readFile, rm, writeFile } from "fs/promises";
import path from "path";

function getStorageDir(): string {
  return process.env.STORAGE_DIR ?? "storage";
}

async function ensureStorageDir(): Promise<void> {
  await mkdir(getStorageDir(), { recursive: true, mode: 0o700 });
}

function filePath(token: string): string {
  return path.join(getStorageDir(), token);
}

export async function writeEncryptedFile(token: string, data: Buffer): Promise<void> {
  await ensureStorageDir();
  await writeFile(filePath(token), data, { mode: 0o600 });
}

export async function readEncryptedFile(token: string): Promise<Buffer | null> {
  try {
    return await readFile(filePath(token));
  } catch {
    return null;
  }
}

export async function deleteEncryptedFile(token: string): Promise<void> {
  try {
    await rm(filePath(token), { force: true });
  } catch {
    // Best-effort cleanup.
  }
}
