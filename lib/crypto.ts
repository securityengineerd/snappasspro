import { NOTE_AAD } from "./constants";

export type EncryptedPayload = {
  ciphertext: string;
  iv: string;
  key: string;
};

function aadBytes(additionalData: string): BufferSource {
  return new TextEncoder().encode(additionalData) as BufferSource;
}

function bufferToBase64Url(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function base64UrlToBuffer(value: string): ArrayBuffer {
  const padded = value.replace(/-/g, "+").replace(/_/g, "/");
  const padLength = (4 - (padded.length % 4)) % 4;
  const base64 = padded + "=".repeat(padLength);
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

export async function importEncryptionKey(keyBase64Url: string): Promise<CryptoKey> {
  const rawKey = base64UrlToBuffer(keyBase64Url);
  return crypto.subtle.importKey("raw", rawKey, { name: "AES-GCM" }, false, [
    "encrypt",
    "decrypt",
  ]);
}

export async function generateEncryptionKey(): Promise<string> {
  const key = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, true, [
    "encrypt",
    "decrypt",
  ]);
  const raw = await crypto.subtle.exportKey("raw", key);
  return bufferToBase64Url(raw);
}

export async function encryptData(data: string | ArrayBuffer): Promise<EncryptedPayload> {
  const keyBase64Url = await generateEncryptionKey();
  return encryptWithKey(data, keyBase64Url);
}

export async function encryptWithKey(
  data: string | ArrayBuffer,
  keyBase64Url: string,
  additionalData = NOTE_AAD,
): Promise<EncryptedPayload> {
  const cryptoKey = await importEncryptionKey(keyBase64Url);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const plaintext =
    typeof data === "string" ? new TextEncoder().encode(data) : new Uint8Array(data);

  const encrypted = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: aadBytes(additionalData) },
    cryptoKey,
    plaintext,
  );

  return {
    ciphertext: bufferToBase64Url(encrypted),
    iv: bufferToBase64Url(iv.buffer),
    key: keyBase64Url,
  };
}

export async function decryptData(
  ciphertext: string,
  iv: string,
  key: string,
  additionalData = NOTE_AAD,
): Promise<ArrayBuffer> {
  const cryptoKey = await importEncryptionKey(key);
  const decrypted = await crypto.subtle.decrypt(
    {
      name: "AES-GCM",
      iv: new Uint8Array(base64UrlToBuffer(iv)),
      additionalData: aadBytes(additionalData),
    },
    cryptoKey,
    base64UrlToBuffer(ciphertext),
  );
  return decrypted;
}

export async function decryptToString(
  ciphertext: string,
  iv: string,
  key: string,
  additionalData = NOTE_AAD,
): Promise<string> {
  const decrypted = await decryptData(ciphertext, iv, key, additionalData);
  return new TextDecoder().decode(decrypted);
}

export function buildShareLink(token: string, key: string): string {
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  return `${origin}/s/${token}#${key}`;
}

export function getKeyFromFragment(): string | null {
  if (typeof window === "undefined") return null;
  const hash = window.location.hash;
  if (!hash || hash.length <= 1) return null;
  return hash.slice(1);
}

export function isValidEncryptionKey(value: string | null | undefined): value is string {
  if (!value) return false;
  try {
    return base64UrlToBytes(value).byteLength === 32;
  } catch {
    return false;
  }
}

export function clearKeyFragment(): void {
  if (typeof window === "undefined") return;
  const url = `${window.location.pathname}${window.location.search}`;
  window.history.replaceState(window.history.state, "", url);
}

export function base64UrlToBytes(value: string): Uint8Array {
  const buffer = base64UrlToBuffer(value);
  return new Uint8Array(buffer);
}
