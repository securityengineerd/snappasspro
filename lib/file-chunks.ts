import { FILE_CHUNK_BYTES, chunkAad } from "@/lib/constants";
import { importEncryptionKey } from "@/lib/crypto";

function aadBytes(fileIndex: number, chunkIndex: number, chunkCount: number): Uint8Array {
  return new TextEncoder().encode(chunkAad(fileIndex, chunkIndex, chunkCount));
}

export function chunkCountFor(size: number): number {
  if (size <= 0) return 0;
  return Math.ceil(size / FILE_CHUNK_BYTES);
}

export function expectedChunkPlainBytes(size: number, chunkIndex: number): number {
  const start = chunkIndex * FILE_CHUNK_BYTES;
  if (start >= size) return 0;
  return Math.min(FILE_CHUNK_BYTES, size - start);
}

/** On-disk and on-the-wire record: 12-byte IV || AES-GCM ciphertext (includes the 16-byte tag). */
export function expectedChunkRecordBytes(size: number, chunkIndex: number): number {
  const plain = expectedChunkPlainBytes(size, chunkIndex);
  if (plain <= 0) return 0;
  return 12 + plain + 16;
}

export function encryptedFileBytes(size: number): number {
  const count = chunkCountFor(size);
  let total = 0;
  for (let index = 0; index < count; index += 1) {
    total += expectedChunkRecordBytes(size, index);
  }
  return total;
}

export async function encryptPlainChunk(
  plain: Uint8Array,
  key: CryptoKey,
  fileIndex: number,
  chunkIndex: number,
  chunkCount: number,
): Promise<Uint8Array> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = new Uint8Array(
    await crypto.subtle.encrypt(
      {
        name: "AES-GCM",
        iv,
        additionalData: aadBytes(fileIndex, chunkIndex, chunkCount) as BufferSource,
      },
      key,
      plain as BufferSource,
    ),
  );
  const record = new Uint8Array(iv.byteLength + encrypted.byteLength);
  record.set(iv, 0);
  record.set(encrypted, iv.byteLength);
  return record;
}

export async function decryptRecord(
  record: Uint8Array,
  key: CryptoKey,
  fileIndex: number,
  chunkIndex: number,
  chunkCount: number,
): Promise<Uint8Array> {
  if (record.byteLength <= 12 + 16) {
    throw new Error("Encrypted chunk is truncated.");
  }
  const iv = record.subarray(0, 12);
  const ciphertext = record.subarray(12);
  const plain = await crypto.subtle.decrypt(
    {
      name: "AES-GCM",
      iv: iv as BufferSource,
      additionalData: aadBytes(fileIndex, chunkIndex, chunkCount) as BufferSource,
    },
    key,
    ciphertext as BufferSource,
  );
  return new Uint8Array(plain);
}

class ByteBuffer {
  private readonly chunks: Uint8Array[] = [];
  private head = 0;
  private offset = 0;
  length = 0;

  push(chunk: Uint8Array): void {
    if (chunk.byteLength === 0) return;
    this.chunks.push(chunk);
    this.length += chunk.byteLength;
  }

  take(count: number): Uint8Array {
    if (count > this.length) {
      throw new Error("Encrypted file ended early.");
    }

    const out = new Uint8Array(count);
    let filled = 0;
    while (filled < count) {
      const current = this.chunks[this.head];
      if (!current) throw new Error("Encrypted file ended early.");
      const available = current.byteLength - this.offset;
      const take = Math.min(available, count - filled);
      out.set(current.subarray(this.offset, this.offset + take), filled);
      filled += take;
      this.offset += take;
      this.length -= take;
      if (this.offset >= current.byteLength) {
        this.head += 1;
        this.offset = 0;
      }
    }

    if (this.head > 16) {
      this.chunks.splice(0, this.head);
      this.head = 0;
    }
    return out;
  }
}

export async function decryptFileStream(
  stream: ReadableStream<Uint8Array>,
  plainSize: number,
  keyBase64Url: string,
  fileIndex: number,
  onProgress?: (ratio: number) => void,
): Promise<Blob> {
  const key = await importEncryptionKey(keyBase64Url);
  const reader = stream.getReader();
  const buffer = new ByteBuffer();
  const parts: BlobPart[] = [];
  let remaining = plainSize;
  const chunkCount = chunkCountFor(plainSize);
  let chunkIndex = 0;

  try {
    while (remaining > 0) {
      const plainLen = Math.min(FILE_CHUNK_BYTES, remaining);
      const recordLen = 12 + plainLen + 16;
      while (buffer.length < recordLen) {
        const { done, value } = await reader.read();
        if (done || !value) throw new Error("Encrypted file ended early.");
        buffer.push(value);
      }
      const plain = await decryptRecord(
        buffer.take(recordLen),
        key,
        fileIndex,
        chunkIndex,
        chunkCount,
      );
      chunkIndex += 1;
      if (plain.byteLength !== plainLen) {
        throw new Error("Decrypted chunk has an unexpected size.");
      }
      parts.push(plain as BlobPart);
      remaining -= plainLen;
      onProgress?.((plainSize - remaining) / plainSize);
    }
  } finally {
    reader.releaseLock();
  }

  return new Blob(parts);
}
