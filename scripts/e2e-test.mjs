#!/usr/bin/env node
/**
 * End-to-end API test for SnapPro.app.
 * Run from the repository root: node scripts/e2e-test.mjs
 * Requires the dev server on :3000 and Redis.
 *
 * Chunk layout must match lib/file-chunks.ts:
 * each record is a 12-byte IV followed by AES-GCM ciphertext (plaintext + 16-byte tag).
 */

import { rm } from "fs/promises";
import path from "path";
import { webcrypto } from "node:crypto";

const BASE = process.env.APP_URL ?? "http://localhost:3000";
const FILE_CHUNK_BYTES = 8 * 1024 * 1024;
const MAX_TOTAL = 1024 * 1024 * 1024;

function bufferToBase64Url(buffer) {
  return Buffer.from(buffer).toString("base64url");
}

function base64UrlToBuffer(value) {
  return Buffer.from(value, "base64url");
}

async function importKey(keyBase64Url) {
  return webcrypto.subtle.importKey("raw", base64UrlToBuffer(keyBase64Url), { name: "AES-GCM" }, false, [
    "encrypt",
    "decrypt",
  ]);
}

async function generateKey() {
  const key = await webcrypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, true, [
    "encrypt",
    "decrypt",
  ]);
  const raw = await webcrypto.subtle.exportKey("raw", key);
  return { key, keyBase64Url: bufferToBase64Url(raw) };
}

async function encryptString(data, keyBase64Url) {
  const cryptoKey = await importKey(keyBase64Url);
  const iv = webcrypto.getRandomValues(new Uint8Array(12));
  const encrypted = await webcrypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    cryptoKey,
    Buffer.from(data, "utf8"),
  );
  return { ciphertext: bufferToBase64Url(encrypted), iv: bufferToBase64Url(iv.buffer) };
}

async function decryptToString(ciphertext, iv, keyBase64Url) {
  const cryptoKey = await importKey(keyBase64Url);
  const decrypted = await webcrypto.subtle.decrypt(
    { name: "AES-GCM", iv: base64UrlToBuffer(iv) },
    cryptoKey,
    base64UrlToBuffer(ciphertext),
  );
  return Buffer.from(decrypted).toString("utf8");
}

async function encryptChunk(plain, cryptoKey) {
  const iv = webcrypto.getRandomValues(new Uint8Array(12));
  const encrypted = Buffer.from(
    await webcrypto.subtle.encrypt({ name: "AES-GCM", iv }, cryptoKey, plain),
  );
  return Buffer.concat([Buffer.from(iv), encrypted]);
}

async function encryptFile(plain, cryptoKey) {
  const chunks = [];
  for (let offset = 0; offset < plain.length; offset += FILE_CHUNK_BYTES) {
    const slice = Buffer.from(plain.subarray(offset, offset + FILE_CHUNK_BYTES));
    chunks.push(await encryptChunk(slice, cryptoKey));
  }
  return chunks;
}

async function decryptFile(bytes, size, cryptoKey) {
  const parts = [];
  let offset = 0;
  let remaining = size;
  while (remaining > 0) {
    const plainLen = Math.min(FILE_CHUNK_BYTES, remaining);
    const recordLen = 12 + plainLen + 16;
    const record = bytes.subarray(offset, offset + recordLen);
    if (record.length !== recordLen) throw new Error("Truncated ciphertext.");
    const plain = Buffer.from(
      await webcrypto.subtle.decrypt(
        { name: "AES-GCM", iv: record.subarray(0, 12) },
        cryptoKey,
        record.subarray(12),
      ),
    );
    if (plain.length !== plainLen) throw new Error("Unexpected plaintext length.");
    parts.push(plain);
    offset += recordLen;
    remaining -= plainLen;
  }
  if (offset !== bytes.length) throw new Error("Ciphertext has trailing bytes.");
  return Buffer.concat(parts);
}

async function cleanup(token) {
  await rm(path.join(process.cwd(), "storage", token), { recursive: true, force: true });
}

async function createShare(body) {
  const response = await fetch(`${BASE}/api/shares`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await response.json().catch(() => ({}));
  return { response, data };
}

async function testNoteShare() {
  const { keyBase64Url } = await generateKey();
  const encrypted = await encryptString(
    JSON.stringify({ type: "note", payload: { text: "warehouse-code-19" } }),
    keyBase64Url,
  );

  const { response, data } = await createShare({
    type: "note",
    ciphertext: encrypted.ciphertext,
    iv: encrypted.iv,
    ttl: 3600,
  });
  if (!response.ok) throw new Error(`Create failed: ${response.status} ${JSON.stringify(data)}`);

  const discarded = await fetch(`${BASE}/api/shares/${data.token}`, { method: "DELETE" });
  if (discarded.status !== 409) throw new Error(`Ready share should not delete: ${discarded.status}`);

  const revealRes = await fetch(`${BASE}/api/shares/${data.token}/reveal`, { method: "POST" });
  if (!revealRes.ok) throw new Error(`Reveal failed: ${revealRes.status}`);
  const revealed = await revealRes.json();
  const decrypted = await decryptToString(revealed.ciphertext, revealed.iv, keyBase64Url);
  const parsed = JSON.parse(decrypted);
  if (parsed.payload.text !== "warehouse-code-19") throw new Error("Note mismatch");

  const second = await fetch(`${BASE}/api/shares/${data.token}/reveal`, { method: "POST" });
  if (second.status !== 404) throw new Error(`Second reveal should be 404, got ${second.status}`);

  console.log("✓ Note share");
}

async function testMultiFileShare() {
  const { key, keyBase64Url } = await generateKey();
  const small = Buffer.from("alpha-secret");
  const large = Buffer.alloc(FILE_CHUNK_BYTES + 32, 0xab);
  const files = [
    { name: "credentials.txt", mime: "text/plain", size: small.length, bytes: small },
    { name: "blob.bin", mime: "application/octet-stream", size: large.length, bytes: large },
  ];
  const encrypted = await encryptString(
    JSON.stringify({
      type: "note",
      payload: {
        text: "meet at dock 4",
        files: files.map(({ name, mime, size }) => ({ name, mime, size })),
      },
    }),
    keyBase64Url,
  );

  const { response, data } = await createShare({
    type: "note",
    ciphertext: encrypted.ciphertext,
    iv: encrypted.iv,
    ttl: 3600,
    files: files.map((file) => ({ size: file.size })),
  });
  if (!response.ok) throw new Error(`Create failed: ${response.status} ${JSON.stringify(data)}`);
  const { token } = data;

  try {
    const early = await fetch(`${BASE}/api/shares/${token}/reveal`, { method: "POST" });
    if (early.status !== 404) throw new Error(`Incomplete reveal should be 404, got ${early.status}`);

    for (let index = 0; index < files.length; index += 1) {
      const chunks = await encryptFile(files[index].bytes, key);
      for (let chunk = 0; chunk < chunks.length; chunk += 1) {
        const upload = await fetch(`${BASE}/api/shares/${token}/files/${index}/chunks/${chunk}`, {
          method: "PUT",
          headers: { "Content-Type": "application/octet-stream" },
          body: chunks[chunk],
        });
        if (!upload.ok) {
          throw new Error(`Chunk ${index}/${chunk} failed: ${upload.status} ${await upload.text()}`);
        }
      }
    }

    const complete = await fetch(`${BASE}/api/shares/${token}/complete`, { method: "POST" });
    if (!complete.ok) throw new Error(`Complete failed: ${complete.status} ${await complete.text()}`);

    const blocked = await fetch(`${BASE}/api/shares/${token}`, { method: "DELETE" });
    if (blocked.status !== 409) throw new Error(`Completed share should not delete: ${blocked.status}`);

    const revealRes = await fetch(`${BASE}/api/shares/${token}/reveal`, { method: "POST" });
    if (!revealRes.ok) throw new Error(`Reveal failed: ${revealRes.status} ${await revealRes.text()}`);
    const revealed = await revealRes.json();
    const note = JSON.parse(await decryptToString(revealed.ciphertext, revealed.iv, keyBase64Url));
    if (note.payload.text !== "meet at dock 4") throw new Error("Note text mismatch");
    if (note.payload.files[1].name !== "blob.bin") throw new Error("File name mismatch");
    if (!revealed.downloadTicket) throw new Error("Missing download ticket");

    const anonymous = await fetch(`${BASE}/api/shares/${token}/files/0`);
    if (anonymous.status !== 401) throw new Error(`Missing ticket should be 401, got ${anonymous.status}`);

    const wrong = await fetch(`${BASE}/api/shares/${token}/files/0`, {
      headers: { "X-Download-Ticket": "not-the-ticket-value!!" },
    });
    if (wrong.status !== 401) throw new Error(`Wrong ticket should be 401, got ${wrong.status}`);

    for (let index = 0; index < files.length; index += 1) {
      const download = await fetch(`${BASE}/api/shares/${token}/files/${index}`, {
        headers: { "X-Download-Ticket": revealed.downloadTicket },
      });
      if (!download.ok) throw new Error(`Download ${index} failed: ${download.status}`);
      const ciphertext = Buffer.from(await download.arrayBuffer());
      const plain = await decryptFile(ciphertext, files[index].size, key);
      if (!plain.equals(files[index].bytes)) throw new Error(`File ${index} content mismatch`);
    }

    const second = await fetch(`${BASE}/api/shares/${token}/reveal`, { method: "POST" });
    if (second.status !== 404) throw new Error(`Second reveal should be 404, got ${second.status}`);

    const again = await fetch(`${BASE}/api/shares/${token}/files/0`, {
      headers: { "X-Download-Ticket": revealed.downloadTicket },
    });
    if (!again.ok) throw new Error("Download should still work after reveal is burned");
  } finally {
    await cleanup(token);
  }

  console.log("✓ Multi-file share");
}

async function testLimits() {
  const tooMany = await createShare({
    type: "note",
    ciphertext: "abc",
    iv: "abc",
    ttl: 3600,
    files: Array.from({ length: 11 }, () => ({ size: 10 })),
  });
  if (tooMany.response.status !== 400 || !String(tooMany.data.error).includes("10")) {
    throw new Error(`Expected a 10-file rejection, got ${tooMany.response.status} ${JSON.stringify(tooMany.data)}`);
  }

  const tooBig = await createShare({
    type: "note",
    ciphertext: "abc",
    iv: "abc",
    ttl: 3600,
    files: [{ size: 600 * 1024 * 1024 }, { size: 600 * 1024 * 1024 }],
  });
  if (tooBig.response.status !== 400 || !String(tooBig.data.error).includes("1 GB")) {
    throw new Error(`Expected a 1 GB rejection, got ${tooBig.response.status} ${JSON.stringify(tooBig.data)}`);
  }

  if (600 * 1024 * 1024 * 2 <= MAX_TOTAL) throw new Error("Test fixture is under the limit.");

  const { response, data } = await createShare({
    type: "note",
    ciphertext: "abc",
    iv: "abcdefghijklmnop",
    ttl: 3600,
    files: [{ size: 20 }],
  });
  if (!response.ok) throw new Error(`Limit fixture create failed: ${response.status}`);

  try {
    const bad = await fetch(`${BASE}/api/shares/${data.token}/files/0/chunks/0`, {
      method: "PUT",
      headers: { "Content-Type": "application/octet-stream" },
      body: Buffer.from("nope"),
    });
    if (bad.status !== 400) throw new Error(`Short chunk should be 400, got ${bad.status}`);

    const reveal = await fetch(`${BASE}/api/shares/${data.token}/reveal`, { method: "POST" });
    if (reveal.status !== 404) throw new Error(`Unfinished share should be 404, got ${reveal.status}`);
  } finally {
    const deleted = await fetch(`${BASE}/api/shares/${data.token}`, { method: "DELETE" });
    if (deleted.status !== 200) throw new Error(`Discard failed: ${deleted.status}`);
    await cleanup(data.token);
  }

  console.log("✓ Upload limits");
}

async function main() {
  console.log(`Testing SnapPro.app at ${BASE}\n`);
  await testNoteShare();
  await testLimits();
  await testMultiFileShare();
  console.log("\nAll tests passed.");
}

main().catch((error) => {
  console.error("Test failed:", error);
  process.exit(1);
});
