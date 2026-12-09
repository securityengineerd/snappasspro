import type { DownloadSession, StoredShareRecord } from "./constants";
import { downloadKey, getRedis, redisKey } from "./redis";

const REPLACE_LUA = `
local current = redis.call('GET', KEYS[1])
if current ~= ARGV[1] then return 0 end
local ttl = redis.call('PTTL', KEYS[1])
if ttl < 1 then return 0 end
redis.call('SET', KEYS[1], ARGV[2], 'PX', ttl)
return ttl
`;

const CONSUME_LUA = `
local raw = redis.call('GET', KEYS[1])
if not raw then return false end
if string.find(raw, '"status":"uploading"', 1, true) then return 'uploading' end
redis.call('DEL', KEYS[1])
return raw
`;

const DELETE_UPLOAD_LUA = `
local current = redis.call('GET', KEYS[1])
if not current then return 0 end
if not string.find(current, '"status":"uploading"', 1, true) then return 0 end
redis.call('DEL', KEYS[1])
return 1
`;

export function parseShareRecord(raw: string): StoredShareRecord | null {
  try {
    const record = JSON.parse(raw) as StoredShareRecord;
    if (record.type !== "note" || typeof record.iv !== "string") return null;
    return record;
  } catch {
    return null;
  }
}

export async function readShareRaw(token: string): Promise<string | null> {
  return getRedis().get(redisKey(token));
}

/** Replace a share record without extending its TTL. Returns remaining TTL in milliseconds. */
export async function replaceShareRecord(
  token: string,
  previousRaw: string,
  next: StoredShareRecord,
): Promise<number | null> {
  const result = await getRedis().eval(
    REPLACE_LUA,
    1,
    redisKey(token),
    previousRaw,
    JSON.stringify(next),
  );
  if (typeof result !== "number" || result < 1) return null;
  return result;
}

export type ConsumeResult =
  | { status: "missing" }
  | { status: "uploading" }
  | { status: "corrupt" }
  | { status: "consumed"; raw: string; record: StoredShareRecord };

/** Atomically read and delete a share. In-progress uploads are left in place. */
export async function consumeShare(token: string): Promise<ConsumeResult> {
  const result = await getRedis().eval(CONSUME_LUA, 1, redisKey(token));
  if (result === "uploading") return { status: "uploading" };
  if (typeof result !== "string" || result.length === 0) return { status: "missing" };
  const record = parseShareRecord(result);
  if (!record) return { status: "corrupt" };
  return { status: "consumed", raw: result, record };
}

export async function restoreShare(token: string, raw: string, ttlSeconds: number): Promise<void> {
  await getRedis().set(redisKey(token), raw, "EX", ttlSeconds);
}

/** Delete a share only while it is still accepting chunks. */
export async function deleteUploadingShare(token: string): Promise<boolean> {
  const result = await getRedis().eval(DELETE_UPLOAD_LUA, 1, redisKey(token));
  return result === 1;
}

export async function writeDownloadSession(
  token: string,
  session: DownloadSession,
  ttlSeconds: number,
): Promise<void> {
  await getRedis().set(downloadKey(token), JSON.stringify(session), "EX", ttlSeconds);
}

export async function readDownloadSession(token: string): Promise<DownloadSession | null> {
  const raw = await getRedis().get(downloadKey(token));
  if (!raw) return null;
  try {
    const session = JSON.parse(raw) as DownloadSession;
    if (typeof session.ticket !== "string" || !Array.isArray(session.files)) return null;
    return session;
  } catch {
    return null;
  }
}
