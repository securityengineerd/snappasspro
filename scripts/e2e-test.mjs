#!/usr/bin/env node
/**
 * End-to-end API test script for Secure Share.
 * Run with: node scripts/e2e-test.mjs (requires dev server on :3000 and Redis)
 */

import { webcrypto } from "node:crypto";

const BASE = process.env.APP_URL ?? "http://localhost:3000";

function bufferToBase64Url(buffer) {
  return Buffer.from(buffer).toString("base64url");
}

function base64UrlToBuffer(value) {
  return Buffer.from(value, "base64url");
}

async function importKey(keyBase64Url) {
  const rawKey = base64UrlToBuffer(keyBase64Url);
  return webcrypto.subtle.importKey("raw", rawKey, { name: "AES-GCM" }, false, [
    "encrypt",
    "decrypt",
  ]);
}

async function encryptData(data) {
  const key = await webcrypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, true, [
    "encrypt",
    "decrypt",
  ]);
  const raw = await webcrypto.subtle.exportKey("raw", key);
  const keyBase64Url = bufferToBase64Url(raw);
  const iv = webcrypto.getRandomValues(new Uint8Array(12));
  const plaintext = typeof data === "string" ? Buffer.from(data, "utf8") : data;
  const encrypted = await webcrypto.subtle.encrypt({ name: "AES-GCM", iv }, key, plaintext);
  return {
    ciphertext: bufferToBase64Url(encrypted),
    iv: bufferToBase64Url(iv.buffer),
    key: keyBase64Url,
  };
}

async function decryptToString(ciphertext, iv, key) {
  const cryptoKey = await importKey(key);
  const decrypted = await webcrypto.subtle.decrypt(
    { name: "AES-GCM", iv: base64UrlToBuffer(iv) },
    cryptoKey,
    base64UrlToBuffer(ciphertext),
  );
  return Buffer.from(decrypted).toString("utf8");
}

async function testCredentialShare() {
  const payload = JSON.stringify({
    type: "credential",
    payload: { username: "testuser", password: "s3cret!" },
  });
  const encrypted = await encryptData(payload);

  const createRes = await fetch(`${BASE}/api/shares`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      type: "credential",
      ciphertext: encrypted.ciphertext,
      iv: encrypted.iv,
      ttl: 3600,
    }),
  });

  if (!createRes.ok) throw new Error(`Create failed: ${createRes.status}`);
  const { token } = await createRes.json();

  const revealRes = await fetch(`${BASE}/api/shares/${token}/reveal`, { method: "POST" });
  if (!revealRes.ok) throw new Error(`Reveal failed: ${revealRes.status}`);
  const revealed = await revealRes.json();
  const decrypted = await decryptToString(revealed.ciphertext, revealed.iv, encrypted.key);
  const parsed = JSON.parse(decrypted);
  if (parsed.payload.username !== "testuser") throw new Error("Credential mismatch");

  const secondReveal = await fetch(`${BASE}/api/shares/${token}/reveal`, { method: "POST" });
  if (secondReveal.status !== 404) throw new Error("Second reveal should return 404");

  console.log("✓ Credential share");
}

async function testCreditCardShare() {
  const payload = JSON.stringify({
    type: "credit_card",
    payload: {
      cardholderName: "Jane Doe",
      number: "4111111111111111",
      expiry: "12/28",
      cvv: "123",
    },
  });
  const encrypted = await encryptData(payload);

  const createRes = await fetch(`${BASE}/api/shares`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      type: "credit_card",
      ciphertext: encrypted.ciphertext,
      iv: encrypted.iv,
      ttl: 86400,
    }),
  });

  if (!createRes.ok) throw new Error(`Create failed: ${createRes.status}`);
  const { token } = await createRes.json();

  const revealRes = await fetch(`${BASE}/api/shares/${token}/reveal`, { method: "POST" });
  const revealed = await revealRes.json();
  const decrypted = await decryptToString(revealed.ciphertext, revealed.iv, encrypted.key);
  const parsed = JSON.parse(decrypted);
  if (parsed.payload.number !== "4111111111111111") throw new Error("Card mismatch");

  console.log("✓ Credit card share");
}

async function testFileShare() {
  const fileContent = Buffer.from("Hello, secure file sharing!");
  const encrypted = await encryptData(fileContent);

  const formData = new FormData();
  formData.append("type", "file");
  formData.append("ciphertext", encrypted.ciphertext);
  formData.append("iv", encrypted.iv);
  formData.append("ttl", "604800");
  formData.append(
    "fileMeta",
    JSON.stringify({ name: "test.txt", mime: "text/plain", size: fileContent.length }),
  );
  formData.append(
    "encryptedBlob",
    new Blob([base64UrlToBuffer(encrypted.ciphertext)]),
    "encrypted.bin",
  );

  const createRes = await fetch(`${BASE}/api/shares`, { method: "POST", body: formData });
  if (!createRes.ok) throw new Error(`File create failed: ${createRes.status}`);
  const { token } = await createRes.json();

  const revealRes = await fetch(`${BASE}/api/shares/${token}/reveal`, { method: "POST" });
  const revealed = await revealRes.json();
  const cryptoKey = await importKey(encrypted.key);
  const decrypted = await webcrypto.subtle.decrypt(
    { name: "AES-GCM", iv: base64UrlToBuffer(revealed.iv) },
    cryptoKey,
    base64UrlToBuffer(revealed.ciphertext),
  );
  const text = Buffer.from(decrypted).toString("utf8");
  if (text !== "Hello, secure file sharing!") throw new Error("File content mismatch");

  console.log("✓ File share");
}

async function main() {
  console.log(`Testing Secure Share at ${BASE}\n`);
  await testCredentialShare();
  await testCreditCardShare();
  await testFileShare();
  console.log("\nAll tests passed.");
}

main().catch((error) => {
  console.error("Test failed:", error.message);
  process.exit(1);
});
