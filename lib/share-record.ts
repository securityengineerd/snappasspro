import type { DownloadSession, StoredShareRecord } from "./constants";

export function parseShareRecord(raw: string): StoredShareRecord | null {
  try {
    const record = JSON.parse(raw) as StoredShareRecord;
    if (record.type !== "note" || typeof record.iv !== "string") return null;
    return record;
  } catch {
    return null;
  }
}

export function parseDownloadSession(raw: string): DownloadSession | null {
  try {
    const session = JSON.parse(raw) as DownloadSession;
    if (typeof session.ticket !== "string" || !Array.isArray(session.files)) return null;
    return session;
  } catch {
    return null;
  }
}
