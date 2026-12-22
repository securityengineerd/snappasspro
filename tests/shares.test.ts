import { env } from "cloudflare:workers";
import { runDurableObjectAlarm, runInDurableObject } from "cloudflare:test";
import { describe, expect, it } from "vitest";

import { buildDataPoint } from "../lib/analytics";
import { chunkObjectKey } from "../lib/storage";
import worker from "./worker";

const IncomingRequest = Request<unknown, IncomingRequestCfProperties>;

async function api(path: string, init?: RequestInit): Promise<Response> {
  return worker.fetch(new IncomingRequest(`https://snappro.app${path}`, init), env as never);
}

async function encryptNote(text: string): Promise<{ ciphertext: string; iv: string; key: string }> {
  const key = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, true, [
    "encrypt",
    "decrypt",
  ]);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    new TextEncoder().encode(JSON.stringify({ type: "note", payload: { text } })),
  );
  return {
    ciphertext: bufferToBase64Url(encrypted),
    iv: bufferToBase64Url(iv.buffer),
    key: bufferToBase64Url(await crypto.subtle.exportKey("raw", key)),
  };
}

function bufferToBase64Url(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function encryptChunk(plain: Uint8Array, key: CryptoKey): Promise<Uint8Array> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, plain));
  const record = new Uint8Array(iv.byteLength + encrypted.byteLength);
  record.set(iv, 0);
  record.set(encrypted, iv.byteLength);
  return record;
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
    const body = (await created.json()) as { token: string };
    expect(body.token).toMatch(/^[A-Za-z0-9_-]{21,24}$/);

    const first = await api(`/api/shares/${body.token}/reveal`, { method: "POST" });
    expect(first.status).toBe(200);
    const revealed = (await first.json()) as { ciphertext: string };
    expect(revealed.ciphertext).toBe(encrypted.ciphertext);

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
    const { token } = (await created.json()) as { token: string };

    const earlyReveal = await api(`/api/shares/${token}/reveal`, { method: "POST" });
    expect(earlyReveal.status).toBe(404);

    const incomplete = await api(`/api/shares/${token}/complete`, { method: "POST" });
    expect(incomplete.status).toBe(400);

    const uploaded = await api(`/api/shares/${token}/files/0/chunks/0`, {
      method: "PUT",
      headers: { "Content-Type": "application/octet-stream" },
      body: record,
    });
    expect(uploaded.status).toBe(200);

    const stored = await env.SHARES_BUCKET.head(chunkObjectKey(token, 0, 0));
    expect(stored?.size).toBe(record.byteLength);

    const completed = await api(`/api/shares/${token}/complete`, { method: "POST" });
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
    const { token } = (await created.json()) as { token: string };

    const uploaded = await api(`/api/shares/${token}/files/0/chunks/0`, {
      method: "PUT",
      headers: { "Content-Type": "application/octet-stream" },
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
