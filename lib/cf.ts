import { env } from "cloudflare:workers";

import type { ShareDurableObject } from "@/durable-objects/share";

export type AppEnv = {
  SHARES: DurableObjectNamespace<ShareDurableObject>;
  SHARES_BUCKET: R2Bucket;
  REVEAL_RATE_LIMITER?: RateLimit;
  ANALYTICS?: AnalyticsEngineDataset;
  ASSETS?: Fetcher;
};

export function getEnv(): AppEnv {
  return env as unknown as AppEnv;
}

export function shareStub(bindings: AppEnv, token: string) {
  // Deterministic per-token object: getByName(token) === get(idFromName(token)).
  return bindings.SHARES.getByName(token);
}

export function getRequestCountry(request: Request): string | undefined {
  const cf = (request as Request & { cf?: { country?: string | null } }).cf;
  const country = cf?.country;
  if (typeof country === "string" && /^[A-Z]{2}$/.test(country)) {
    return country;
  }
  return undefined;
}

export function getClientIp(request: Request): string {
  const connecting = request.headers.get("cf-connecting-ip")?.trim();
  if (connecting) return connecting;
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0]?.trim() || "unknown";
  return "unknown";
}
