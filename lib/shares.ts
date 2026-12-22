import type { DownloadSession, StoredShareRecord } from "./constants";
import { shareStub, type AppEnv } from "./cf";
import { parseShareRecord, type ConsumeResult } from "./share-do";

export { parseShareRecord };
export type { ConsumeResult };

export async function pingShares(bindings: AppEnv): Promise<boolean> {
  try {
    return await shareStub(bindings, "__health__").ping();
  } catch {
    return false;
  }
}

export async function createShareRecord(
  bindings: AppEnv,
  token: string,
  record: StoredShareRecord,
  ttlSeconds: number,
  uploadSecretHash: string | null,
  requestedTtl: number,
): Promise<boolean> {
  return shareStub(bindings, token).createShare(
    JSON.stringify(record),
    ttlSeconds,
    uploadSecretHash,
    requestedTtl,
  );
}

export async function readUploadSecretHash(bindings: AppEnv, token: string): Promise<string | null> {
  return shareStub(bindings, token).readUploadSecretHash();
}

export async function completeUpload(
  bindings: AppEnv,
  token: string,
  previousRaw: string,
  next: StoredShareRecord,
): Promise<number | null> {
  return shareStub(bindings, token).completeUpload(previousRaw, JSON.stringify(next));
}

export async function readShareRaw(bindings: AppEnv, token: string): Promise<string | null> {
  return shareStub(bindings, token).readShareRaw();
}

export async function replaceShareRecord(
  bindings: AppEnv,
  token: string,
  previousRaw: string,
  next: StoredShareRecord,
): Promise<number | null> {
  return shareStub(bindings, token).replaceShareRecord(previousRaw, JSON.stringify(next));
}

export async function consumeShare(bindings: AppEnv, token: string): Promise<ConsumeResult> {
  return shareStub(bindings, token).consumeShare();
}

export async function restoreShare(
  bindings: AppEnv,
  token: string,
  raw: string,
  ttlSeconds: number,
): Promise<void> {
  await shareStub(bindings, token).restoreShare(raw, ttlSeconds);
}

export async function deleteUploadingShare(bindings: AppEnv, token: string): Promise<boolean> {
  return shareStub(bindings, token).deleteUploadingShare();
}

export async function writeDownloadSession(
  bindings: AppEnv,
  token: string,
  session: DownloadSession,
  ttlSeconds: number,
): Promise<void> {
  await shareStub(bindings, token).writeDownloadSession(session, ttlSeconds);
}

export async function readDownloadSession(
  bindings: AppEnv,
  token: string,
): Promise<DownloadSession | null> {
  return shareStub(bindings, token).readDownloadSession();
}

export async function purgeShare(bindings: AppEnv, token: string): Promise<void> {
  await shareStub(bindings, token).purge();
}
