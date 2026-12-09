export const REDIS_PREFIX = "secure-share:";

export const TTL_OPTIONS = [
  { label: "1 hour", value: 3600 },
  { label: "1 day", value: 86400 },
  { label: "1 week", value: 604800 },
] as const;

export const DEFAULT_TTL = 604800;

/** A share can carry this many files. */
export const MAX_FILE_COUNT = 10;

/** Plaintext bytes across every file in one share. */
export const MAX_TOTAL_SIZE_BYTES = 1024 * 1024 * 1024;

/**
 * Plaintext per AES-GCM record.
 * 8 MB plus the 12-byte IV and 16-byte tag stays under the 10 MB body buffers
 * common to proxies, so a 1 GB file is a sequence of small requests.
 */
export const FILE_CHUNK_BYTES = 8 * 1024 * 1024;

/** How long encrypted files remain downloadable after the one-time reveal. */
export const DOWNLOAD_WINDOW_SECONDS = 6 * 60 * 60;

export const DOWNLOAD_WINDOW_LABEL = "6 hours";

export const DOWNLOAD_TICKET_HEADER = "x-download-ticket";

export const TOKEN_PATTERN = /^[A-Za-z0-9_-]{21,24}$/;

export type ShareType = "note";

export type FileMetaPayload = {
  name: string;
  mime: string;
  size: number;
};

export type NotePayload = {
  text: string;
  /** Legacy single-file shares. */
  fileMeta?: FileMetaPayload;
  files?: FileMetaPayload[];
};

export type ShareEnvelope = {
  type: "note";
  payload: NotePayload;
};

export type StoredFileRecord = {
  size: number;
};

export type StoredShareRecord = {
  type: ShareType;
  ciphertext?: string;
  iv: string;
  /** Absent on text-only and legacy shares, which are ready immediately. */
  status?: "uploading" | "ready";
  files?: StoredFileRecord[];
  /** Legacy single-file shares stored as one ciphertext blob. */
  fileMeta?: FileMetaPayload;
  hasFile?: boolean;
  fileIv?: string;
};

export type DownloadSession = {
  ticket: string;
  files: StoredFileRecord[];
};
