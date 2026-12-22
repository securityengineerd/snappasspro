const WINDOW_SECONDS = 60;
const MAX_REQUESTS = 10;

type RateLimitEnv = {
  REVEAL_RATE_LIMITER?: RateLimit;
};

export async function checkRateLimit(
  bindings: RateLimitEnv | undefined,
  key: string,
): Promise<{ allowed: boolean; retryAfter?: number }> {
  const limiter = bindings?.REVEAL_RATE_LIMITER;
  if (!limiter || typeof limiter.limit !== "function") {
    return { allowed: true };
  }

  try {
    const { success } = await limiter.limit({ key });
    if (success) return { allowed: true };
    return { allowed: false, retryAfter: WINDOW_SECONDS };
  } catch {
    return { allowed: true };
  }
}

export const REVEAL_RATE_LIMIT = {
  windowSeconds: WINDOW_SECONDS,
  maxRequests: MAX_REQUESTS,
};
