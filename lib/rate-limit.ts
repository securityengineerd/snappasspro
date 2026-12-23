const WINDOW_SECONDS = 60;

type RateLimitEnv = {
  CREATE_RATE_LIMITER?: RateLimit;
  UPLOAD_RATE_LIMITER?: RateLimit;
  REVEAL_RATE_LIMITER?: RateLimit;
};

export type RateLimitKind = "create" | "upload" | "reveal";

function limiterFor(bindings: RateLimitEnv | undefined, kind: RateLimitKind): RateLimit | undefined {
  if (kind === "create") return bindings?.CREATE_RATE_LIMITER;
  if (kind === "upload") return bindings?.UPLOAD_RATE_LIMITER;
  return bindings?.REVEAL_RATE_LIMITER;
}

export async function checkRateLimit(
  bindings: RateLimitEnv | undefined,
  kind: RateLimitKind,
  key: string,
): Promise<{ allowed: boolean; retryAfter?: number }> {
  const limiter = limiterFor(bindings, kind);
  if (!limiter || typeof limiter.limit !== "function") {
    return { allowed: true };
  }

  try {
    const { success } = await limiter.limit({ key: `${kind}:${key}` });
    if (success) return { allowed: true };
    return { allowed: false, retryAfter: WINDOW_SECONDS };
  } catch {
    return { allowed: true };
  }
}
