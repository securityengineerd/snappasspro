export const REDIS_PREFIX = "secure-share:";

export const TTL_OPTIONS = [
  { label: "1 hour", value: 3600 },
  { label: "1 day", value: 86400 },
  { label: "1 week", value: 604800 },
] as const;

export const DEFAULT_TTL = 604800;

export const MAX_FILE_SIZE_MB = Number(process.env.MAX_FILE_SIZE_MB ?? 100);
export const MAX_FILE_SIZE_BYTES = MAX_FILE_SIZE_MB * 1024 * 1024;

export const TOKEN_PATTERN = /^[A-Za-z0-9_-]{21,24}$/;

export type ShareType = "note";

export type FileMetaPayload = {
  name: string;
  mime: string;
  size: number;
};

export type NotePayload = {
  text: string;
  fileMeta?: FileMetaPayload;
};

export type ShareEnvelope = {
  type: "note";
  payload: NotePayload;
};

export type StoredShareRecord = {
  type: ShareType;
  ciphertext?: string;
  iv: string;
  fileMeta?: FileMetaPayload;
  hasFile?: boolean;
  fileIv?: string;
};
