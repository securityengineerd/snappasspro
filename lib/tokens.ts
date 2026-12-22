import { nanoid } from "nanoid";

import { TOKEN_PATTERN } from "./constants";

export function generateToken(): string {
  return nanoid(22);
}

export function generateUploadSecret(): string {
  return nanoid(32);
}

export function isValidToken(token: string): boolean {
  return TOKEN_PATTERN.test(token);
}
