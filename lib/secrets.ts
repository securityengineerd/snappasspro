import { ticketsMatch } from "./tickets";

export async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function uploadSecretMatches(secret: string, expectedHash: string): Promise<boolean> {
  if (!secret || !expectedHash) return false;
  const actualHash = await sha256Hex(secret);
  return ticketsMatch(expectedHash, actualHash);
}
