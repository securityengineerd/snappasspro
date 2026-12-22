import { FILE_CHUNK_BYTES } from "@/lib/constants";
import {
  buildShareLink,
  encryptWithKey,
  generateEncryptionKey,
  importEncryptionKey,
} from "@/lib/crypto";
import {
  chunkCountFor,
  decryptFileStream,
  encryptPlainChunk,
  expectedChunkRecordBytes,
} from "@/lib/file-chunks";

export type UploadProgressStatus = "encrypting" | "uploading" | "done";

export type SharePhase = "encrypting" | "uploading" | "finishing";

type UploadFile = {
  id: string;
  file: File;
};

type CreateNoteShareInput = {
  text: string;
  ttl: number;
  files: UploadFile[];
  onFileProgress: (id: string, progress: number, status: UploadProgressStatus) => void;
  onPhase: (phase: SharePhase) => void;
};

class UploadRejectedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UploadRejectedError";
  }
}

async function errorMessage(response: Response, fallback: string): Promise<string> {
  const data = (await response.json().catch(() => ({}))) as { error?: string };
  return data.error ?? fallback;
}

function putChunk(
  url: string,
  body: Blob,
  uploadSecret: string,
  onProgress: (loaded: number, total: number) => void,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    xhr.setRequestHeader("Content-Type", "application/octet-stream");
    xhr.setRequestHeader("X-Upload-Secret", uploadSecret);
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress(event.loaded, event.total);
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve();
        return;
      }
      let message = `Upload failed (${xhr.status}).`;
      try {
        const data = JSON.parse(xhr.responseText) as { error?: string };
        if (data.error) message = data.error;
      } catch {
        // Keep the status fallback.
      }
      if (xhr.status >= 400 && xhr.status < 500) {
        reject(new UploadRejectedError(message));
        return;
      }
      reject(new Error(message));
    };
    xhr.onerror = () => reject(new Error("Upload failed."));
    xhr.send(body);
  });
}

async function withRetry(task: () => Promise<void>): Promise<void> {
  let lastError: unknown;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      await task();
      return;
    } catch (error) {
      if (error instanceof UploadRejectedError) throw error;
      lastError = error;
      await new Promise((resolve) => setTimeout(resolve, 400 * (attempt + 1)));
    }
  }
  throw lastError instanceof Error ? lastError : new Error("Upload failed.");
}

async function uploadFile(
  token: string,
  fileIndex: number,
  file: File,
  key: CryptoKey,
  uploadSecret: string,
  onProgress: (ratio: number, status: UploadProgressStatus) => void,
): Promise<void> {
  const chunkCount = chunkCountFor(file.size);
  for (let chunkIndex = 0; chunkIndex < chunkCount; chunkIndex += 1) {
    const start = chunkIndex * FILE_CHUNK_BYTES;
    const end = Math.min(file.size, start + FILE_CHUNK_BYTES);
    const span = 1 / chunkCount;
    const chunkStart = chunkIndex * span;

    onProgress(chunkStart, "encrypting");
    const plain = new Uint8Array(await file.slice(start, end).arrayBuffer());
    const record = await encryptPlainChunk(plain, key, fileIndex, chunkIndex, chunkCount);
    if (record.byteLength !== expectedChunkRecordBytes(file.size, chunkIndex)) {
      throw new Error("Encryption produced an unexpected chunk size.");
    }

    const url = `/api/shares/${token}/files/${fileIndex}/chunks/${chunkIndex}`;
    const blob = new Blob([record as BlobPart]);
    await withRetry(() =>
      putChunk(url, blob, uploadSecret, (loaded, total) => {
        const fraction = total > 0 ? loaded / total : 1;
        onProgress(chunkStart + span * fraction, "uploading");
      }),
    );
  }
  onProgress(1, "done");
}

export async function createNoteShare(input: CreateNoteShareInput): Promise<string> {
  const keyBase64Url = await generateEncryptionKey();
  const cryptoKey = await importEncryptionKey(keyBase64Url);
  const fileMeta = input.files.map((item) => ({
    name: item.file.name,
    mime: item.file.type || "application/octet-stream",
    size: item.file.size,
  }));

  input.onPhase("encrypting");
  const envelope = JSON.stringify({
    type: "note",
    payload: {
      text: input.text,
      files: fileMeta.length > 0 ? fileMeta : undefined,
    },
  });
  const encrypted = await encryptWithKey(envelope, keyBase64Url);

  const response = await fetch("/api/shares", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      type: "note",
      ciphertext: encrypted.ciphertext,
      iv: encrypted.iv,
      ttl: input.ttl,
      files: fileMeta.length > 0 ? fileMeta.map((file) => ({ size: file.size })) : undefined,
    }),
  });

  if (!response.ok) {
    throw new Error(await errorMessage(response, "Failed to create share."));
  }

  const created = (await response.json()) as { token?: string; uploadSecret?: string };
  if (!created.token) throw new Error("Failed to create share.");

  if (input.files.length === 0) {
    return buildShareLink(created.token, keyBase64Url);
  }
  if (!created.uploadSecret) throw new Error("Failed to create share.");

  const uploadHeaders = { "X-Upload-Secret": created.uploadSecret };

  try {
    input.onPhase("uploading");
    for (let index = 0; index < input.files.length; index += 1) {
      const item = input.files[index];
      if (!item) continue;
      await uploadFile(
        created.token,
        index,
        item.file,
        cryptoKey,
        created.uploadSecret,
        (ratio, status) => {
          input.onFileProgress(item.id, ratio, status);
        },
      );
    }

    input.onPhase("finishing");
    const complete = await fetch(`/api/shares/${created.token}/complete`, {
      method: "POST",
      headers: uploadHeaders,
    });
    if (!complete.ok) {
      throw new Error(await errorMessage(complete, "Failed to finish the upload."));
    }
  } catch (error) {
    await fetch(`/api/shares/${created.token}`, {
      method: "DELETE",
      headers: uploadHeaders,
    }).catch(() => undefined);
    throw error;
  }

  return buildShareLink(created.token, keyBase64Url);
}

export async function downloadDecryptedFile(options: {
  token: string;
  index: number;
  ticket: string;
  size: number;
  key: string;
  onProgress: (ratio: number) => void;
}): Promise<Blob> {
  const response = await fetch(`/api/shares/${options.token}/files/${options.index}`, {
    headers: { "X-Download-Ticket": options.ticket },
  });
  if (!response.ok || !response.body) {
    throw new Error(await errorMessage(response, "Couldn't download the file."));
  }
  return decryptFileStream(
    response.body,
    options.size,
    options.key,
    options.index,
    options.onProgress,
  );
}

export function saveBlob(blob: Blob, fileName: string): void {
  const base = fileName.split(/[/\\]/).pop() ?? "download";
  const safeName = base.replace(/[\r\n"]/g, "").trim() || "download";
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = safeName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  // Keep the blob URL alive long enough for a large browser download to start.
  setTimeout(() => URL.revokeObjectURL(url), 45_000);
}
