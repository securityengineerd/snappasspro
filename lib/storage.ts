import { MAX_FILE_COUNT, TOKEN_PATTERN } from "./constants";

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

function assertChunkSlot(fileIndex: number, chunkIndex: number): void {
  if (!Number.isInteger(fileIndex) || fileIndex < 0 || fileIndex >= MAX_FILE_COUNT) {
    throw new Error("Invalid file index.");
  }
  if (!Number.isInteger(chunkIndex) || chunkIndex < 0 || chunkIndex > 10_000) {
    throw new Error("Invalid chunk index.");
  }
}

export function sharePrefix(token: string): string {
  assertSafeToken(token);
  return `shares/${token}/`;
}

export function chunkObjectKey(token: string, fileIndex: number, chunkIndex: number): string {
  assertSafeToken(token);
  assertChunkSlot(fileIndex, chunkIndex);
  return `shares/${token}/${fileIndex}/${chunkIndex}`;
}

export async function writeExactChunk(
  bucket: R2Bucket,
  key: string,
  body: ReadableStream<Uint8Array>,
  expectedBytes: number,
): Promise<void> {
  let written = 0;
  const counter = new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, controller) {
      written += chunk.byteLength;
      if (written > expectedBytes) {
        throw new ChunkSizeError();
      }
      controller.enqueue(chunk);
    },
    flush() {
      if (written !== expectedBytes) {
        throw new ChunkSizeError();
      }
    },
  });

  const fixed = new FixedLengthStream(expectedBytes);
  const pipeline = body.pipeThrough(counter).pipeTo(fixed.writable);
  try {
    await Promise.all([bucket.put(key, fixed.readable), pipeline]);
  } catch (error) {
    await bucket.delete(key).catch(() => undefined);
    if (error instanceof ChunkSizeError) throw error;
    if (error instanceof Error && error.name === "ChunkSizeError") throw error;
    throw error;
  }
}

export async function chunkExistsWithSize(
  bucket: R2Bucket,
  key: string,
  expectedBytes: number,
): Promise<boolean> {
  const head = await bucket.head(key);
  return Boolean(head && head.size === expectedBytes);
}

export async function readChunkStream(
  bucket: R2Bucket,
  key: string,
): Promise<ReadableStream<Uint8Array> | null> {
  const object = await bucket.get(key);
  return object?.body ?? null;
}

export function streamChunkedFile(
  bucket: R2Bucket,
  token: string,
  fileIndex: number,
  chunkCount: number,
): ReadableStream<Uint8Array> {
  let nextChunk = 0;
  let reader: ReadableStreamDefaultReader<Uint8Array> | null = null;

  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        while (true) {
          if (!reader) {
            if (nextChunk >= chunkCount) {
              controller.close();
              return;
            }
            const key = chunkObjectKey(token, fileIndex, nextChunk);
            nextChunk += 1;
            const body = await readChunkStream(bucket, key);
            if (!body) {
              controller.error(new Error("Failed to read file."));
              return;
            }
            reader = body.getReader();
          }

          const { done, value } = await reader.read();
          if (done) {
            reader = null;
            continue;
          }
          if (value) {
            controller.enqueue(value);
            return;
          }
        }
      } catch (error) {
        controller.error(error instanceof Error ? error : new Error("Failed to read file."));
      }
    },
    async cancel() {
      await reader?.cancel().catch(() => undefined);
    },
  });
}

export async function deleteShareObjects(bucket: R2Bucket, token: string): Promise<void> {
  let prefix: string;
  try {
    prefix = sharePrefix(token);
  } catch {
    return;
  }

  let cursor: string | undefined;
  do {
    const listed = await bucket.list({ prefix, cursor, limit: 1000 });
    const keys = listed.objects.map((object) => object.key);
    if (keys.length > 0) {
      await bucket.delete(keys);
    }
    cursor = listed.truncated ? listed.cursor : undefined;
  } while (cursor);
}
