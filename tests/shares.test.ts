import { env } from "cloudflare:workers";
import { runDurableObjectAlarm, runInDurableObject } from "cloudflare:test";
import { describe, expect, it } from "vitest";

import { buildDataPoint } from "../lib/analytics";
import { NOTE_AAD, UPLOAD_TTL_SECONDS, chunkAad } from "../lib/constants";
import { decryptToString, encryptWithKey, isValidEncryptionKey } from "../lib/crypto";
import { decryptRecord, encryptPlainChunk } from "../lib/file-chunks";
import { chunkObjectKey } from "../lib/storage";
import worker from "./worker";

const IncomingRequest = Request<unknown, IncomingRequestCfProperties>;

async function api(path: string, init: RequestInit = {}, ip = crypto.randomUUID()): Promise<Response> {
  const headers = new Headers(init.headers);
  if (!headers.has("CF-Connecting-IP")) headers.set("CF-Connecting-IP", ip);
  return worker.fetch(
    new IncomingRequest(`https://snappro.app${path}`, { ...init, headers }),
    env as never,
  );
}

async function encryptNote(text: string): Promise<{ ciphertext: string; iv: string; key: string }> {
  const key = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, true, [
    "encrypt",
    "decrypt",
  ]);
  const keyBase64Url = bufferToBase64Url(await crypto.subtle.exportKey("raw", key));
  const encrypted = await encryptWithKey(
    JSON.stringify({ type: "note", payload: { text } }),
    keyBase64Url,
  );
  return { ciphertext: encrypted.ciphertext, iv: encrypted.iv, key: keyBase64Url };
}

function bufferToBase64Url(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function encryptChunk(
  plain: Uint8Array,
  key: CryptoKey,
  fileIndex = 0,
  chunkIndex = 0,
  chunkCount = 1,
): Promise<Uint8Array> {
  return encryptPlainChunk(plain, key, fileIndex, chunkIndex, chunkCount);
}

describe("share lifecycle", () => {
  it("creates a text share and burns it after the first reveal", async () => {
    const encrypted = await encryptNote("warehouse-code-19");
    const created = await api("/api/shares", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        type: "note",
        ciphertext: encrypted.ciphertext,
        iv: encrypted.iv,
        ttl: 3600,
      }),
    });
    expect(created.status).toBe(200);
    const body = (await created.json()) as { token: string; uploadSecret?: string };
    expect(body.token).toMatch(/^[A-Za-z0-9_-]{21,24}$/);
    expect(body.uploadSecret).toBeUndefined();

    const first = await api(`/api/shares/${body.token}/reveal`, { method: "POST" });
    expect(first.status).toBe(200);
    const revealed = (await first.json()) as { ciphertext: string; iv: string };
    expect(revealed.ciphertext).toBe(encrypted.ciphertext);
    expect(await decryptToString(revealed.ciphertext, revealed.iv, encrypted.key)).toContain(
      "warehouse-code-19",
    );

    const second = await api(`/api/shares/${body.token}/reveal`, { method: "POST" });
    expect(second.status).toBe(404);
  });

  it("uploads chunks, completes the share, and validates download tickets", async () => {
    const key = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, true, [
      "encrypt",
      "decrypt",
    ]);
    const plain = new TextEncoder().encode("alpha-secret-file");
    const record = await encryptChunk(plain, key);
    const note = await encryptNote("file share");

    const created = await api("/api/shares", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        type: "note",
        ciphertext: note.ciphertext,
        iv: note.iv,
        ttl: 3600,
        files: [{ size: plain.byteLength }],
      }),
    });
    expect(created.status).toBe(200);
    const createdBody = (await created.json()) as {
      token: string;
      uploadSecret: string;
      uploadExpiresIn: number;
    };
    const { token, uploadSecret } = createdBody;
    expect(uploadSecret).toMatch(/^[A-Za-z0-9_-]{32}$/);
    expect(createdBody.uploadExpiresIn).toBe(UPLOAD_TTL_SECONDS);

    const earlyReveal = await api(`/api/shares/${token}/reveal`, { method: "POST" });
    expect(earlyReveal.status).toBe(404);

    const incomplete = await api(`/api/shares/${token}/complete`, {
      method: "POST",
      headers: { "X-Upload-Secret": uploadSecret },
    });
    expect(incomplete.status).toBe(400);

    const uploaded = await api(`/api/shares/${token}/files/0/chunks/0`, {
      method: "PUT",
      headers: {
        "Content-Type": "application/octet-stream",
        "X-Upload-Secret": uploadSecret,
      },
      body: record,
    });
    expect(uploaded.status).toBe(200);

    const stored = await env.SHARES_BUCKET.head(chunkObjectKey(token, 0, 0));
    expect(stored?.size).toBe(record.byteLength);

    const completed = await api(`/api/shares/${token}/complete`, {
      method: "POST",
      headers: { "X-Upload-Secret": uploadSecret },
    });
    expect(completed.status).toBe(200);

    const revealed = await api(`/api/shares/${token}/reveal`, { method: "POST" });
    expect(revealed.status).toBe(200);
    const payload = (await revealed.json()) as { downloadTicket: string };
    expect(payload.downloadTicket).toBeTruthy();

    const missing = await api(`/api/shares/${token}/files/0`);
    expect(missing.status).toBe(401);

    const wrong = await api(`/api/shares/${token}/files/0`, {
      headers: { "X-Download-Ticket": "not-the-ticket-value!!" },
    });
    expect(wrong.status).toBe(401);

    const download = await api(`/api/shares/${token}/files/0`, {
      headers: { "X-Download-Ticket": payload.downloadTicket },
    });
    expect(download.status).toBe(200);
    const bytes = new Uint8Array(await download.arrayBuffer());
    expect(bytes.byteLength).toBe(record.byteLength);
    const decrypted = await decryptRecord(bytes, key, 0, 0, 1);
    expect(new TextDecoder().decode(decrypted)).toBe("alpha-secret-file");

    const burned = await api(`/api/shares/${token}/reveal`, { method: "POST" });
    expect(burned.status).toBe(404);

    const again = await api(`/api/shares/${token}/files/0`, {
      headers: { "X-Download-Ticket": payload.downloadTicket },
    });
    expect(again.status).toBe(200);
  });

  it("cleans R2 objects and Durable Object storage when the alarm fires", async () => {
    const key = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, true, [
      "encrypt",
      "decrypt",
    ]);
    const plain = new TextEncoder().encode("expire-me");
    const record = await encryptChunk(plain, key);
    const note = await encryptNote("expiring file");

    const created = await api("/api/shares", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        type: "note",
        ciphertext: note.ciphertext,
        iv: note.iv,
        ttl: 3600,
        files: [{ size: plain.byteLength }],
      }),
    });
    const { token, uploadSecret } = (await created.json()) as {
      token: string;
      uploadSecret: string;
    };

    const uploaded = await api(`/api/shares/${token}/files/0/chunks/0`, {
      method: "PUT",
      headers: {
        "Content-Type": "application/octet-stream",
        "X-Upload-Secret": uploadSecret,
      },
      body: record,
    });
    expect(uploaded.status).toBe(200);
    expect(await env.SHARES_BUCKET.head(chunkObjectKey(token, 0, 0))).toBeTruthy();

    const stub = env.SHARES.getByName(token);
    await runInDurableObject(stub, async (_instance, state) => {
      state.storage.sql.exec("UPDATE share SET expires_at = ?", Date.now() - 1000);
      await state.storage.setAlarm(Date.now() + 60_000);
    });

    const ran = await runDurableObjectAlarm(stub);
    expect(ran).toBe(true);
    expect(await env.SHARES_BUCKET.head(chunkObjectKey(token, 0, 0))).toBeNull();

    await runInDurableObject(stub, async (_instance, state) => {
      const rows = state.storage.sql.exec<{ count: number }>("SELECT COUNT(*) AS count FROM share").toArray();
      expect(rows[0]?.count ?? 0).toBe(0);
      expect(await state.storage.getAlarm()).toBeNull();
    });
  });
});

describe("upload authorization and abuse controls", () => {
  it("requires the upload secret and rejects overwritten chunks", async () => {
    const key = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, true, [
      "encrypt",
      "decrypt",
    ]);
    const plain = new TextEncoder().encode("secret-bytes");
    const record = await encryptChunk(plain, key);
    const note = await encryptNote("auth");

    const created = await api("/api/shares", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        type: "note",
        ciphertext: note.ciphertext,
        iv: note.iv,
        ttl: 86400,
        files: [{ size: plain.byteLength }],
      }),
    });
    const { token, uploadSecret } = (await created.json()) as {
      token: string;
      uploadSecret: string;
    };

    const stub = env.SHARES.getByName(token);
    await runInDurableObject(stub, async (_instance, state) => {
      const row = state.storage.sql
        .exec<{ expires_at: number; upload_secret_hash: string | null; requested_ttl: number }>(
          "SELECT expires_at, upload_secret_hash, requested_ttl FROM share WHERE id = 1",
        )
        .one();
      expect(row.upload_secret_hash).toBeTruthy();
      expect(row.upload_secret_hash).not.toBe(uploadSecret);
      expect(row.requested_ttl).toBe(86400);
      expect(row.expires_at).toBeLessThanOrEqual(Date.now() + UPLOAD_TTL_SECONDS * 1000 + 5_000);
      expect(row.expires_at).toBeGreaterThan(Date.now() + 60 * 60 * 1000);
    });

    const missing = await api(`/api/shares/${token}/files/0/chunks/0`, {
      method: "PUT",
      headers: { "Content-Type": "application/octet-stream" },
      body: record,
    });
    expect(missing.status).toBe(401);

    const wrong = await api(`/api/shares/${token}/complete`, {
      method: "POST",
      headers: { "X-Upload-Secret": "definitely-not-the-upload-secret" },
    });
    expect(wrong.status).toBe(401);

    const uploaded = await api(`/api/shares/${token}/files/0/chunks/0`, {
      method: "PUT",
      headers: {
        "Content-Type": "application/octet-stream",
        "X-Upload-Secret": uploadSecret,
      },
      body: record,
    });
    expect(uploaded.status).toBe(200);

    const overwrite = await api(`/api/shares/${token}/files/0/chunks/0`, {
      method: "PUT",
      headers: {
        "Content-Type": "application/octet-stream",
        "X-Upload-Secret": uploadSecret,
      },
      body: record,
    });
    expect(overwrite.status).toBe(409);

    const discarded = await api(`/api/shares/${token}`, {
      method: "DELETE",
      headers: { "X-Upload-Secret": uploadSecret },
    });
    expect(discarded.status).toBe(200);
  });

  it("rejects oversized create bodies before parsing JSON", async () => {
    const huge = "x".repeat(2_200_100);
    const response = await api("/api/shares", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Content-Length": String(huge.length),
      },
      body: huge,
    });
    expect(response.status).toBe(413);
  });

  it("rate-limits share creation by CF-Connecting-IP", async () => {
    const ip = "203.0.113.50";
    let lastStatus = 0;
    for (let i = 0; i < 11; i += 1) {
      const response = await api(
        "/api/shares",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            type: "note",
            ciphertext: "abc",
            iv: "abcdefghijklmnop",
            ttl: 3600,
          }),
        },
        ip,
      );
      lastStatus = response.status;
    }
    expect(lastStatus).toBe(429);
  });
});

describe("crypto bindings and fragment validation", () => {
  it("binds note ciphertext to v2 AAD", async () => {
    const encrypted = await encryptNote("aad-note");
    await expect(decryptToString(encrypted.ciphertext, encrypted.iv, encrypted.key, "wrong-aad")).rejects.toThrow();
    expect(await decryptToString(encrypted.ciphertext, encrypted.iv, encrypted.key, NOTE_AAD)).toContain(
      "aad-note",
    );
  });

  it("rejects chunk decryption when AAD position changes", async () => {
    const key = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, true, [
      "encrypt",
      "decrypt",
    ]);
    const plain = new TextEncoder().encode("chunk-aad");
    const record = await encryptPlainChunk(plain, key, 0, 0, 2);
    await expect(decryptRecord(record, key, 0, 1, 2)).rejects.toThrow();
    const ok = await decryptRecord(record, key, 0, 0, 2);
    expect(new TextDecoder().decode(ok)).toBe("chunk-aad");
    expect(chunkAad(0, 0, 2)).toBe("snappro|v2|chunk|0|0|2");
  });

  it("accepts only 32-byte URL fragment keys", async () => {
    const key = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, true, [
      "encrypt",
      "decrypt",
    ]);
    const raw = bufferToBase64Url(await crypto.subtle.exportKey("raw", key));
    expect(isValidEncryptionKey(raw)).toBe(true);
    expect(isValidEncryptionKey("short")).toBe(false);
    expect(isValidEncryptionKey(raw.slice(0, 10))).toBe(false);
    expect(isValidEncryptionKey(null)).toBe(false);
  });
});

describe("analytics payloads", () => {
  it("records only coarse anonymous fields", () => {
    const point = buildDataPoint({
      event: "share_created",
      shareType: "file",
      ttlSeconds: 3600,
      fileCount: 2,
      totalBytes: 2048,
      country: "US",
    });
    const serialized = JSON.stringify(point);
    expect(point.blobs).toEqual(["share_created", "file", "1h", "lt_1mb", "US"]);
    expect(serialized).not.toMatch(/token/i);
    expect(serialized).not.toContain("/api/shares/");
    expect(serialized).not.toContain("filename");
  });

  it("no-ops when the analytics binding is missing", async () => {
    const { trackEvent } = await import("../lib/analytics");
    expect(() =>
      trackEvent(undefined, {
        event: "share_revealed",
        shareType: "text",
      }),
    ).not.toThrow();
  });
});
