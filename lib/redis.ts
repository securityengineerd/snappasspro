import Redis from "ioredis";

import { REDIS_PREFIX } from "./constants";

let redis: Redis | null = null;

export function getRedis(): Redis {
  if (redis) return redis;

  const url = process.env.REDIS_URL;
  if (url) {
    redis = new Redis(url);
  } else {
    const host = process.env.REDIS_HOST ?? "localhost";
    const port = Number(process.env.REDIS_PORT ?? 6379);
    const db = Number(process.env.REDIS_DB ?? 0);
    redis = new Redis({ host, port, db });
  }

  return redis;
}

export function redisKey(token: string): string {
  return `${REDIS_PREFIX}${token}`;
}

export function downloadKey(token: string): string {
  return `${REDIS_PREFIX}dl:${token}`;
}

export async function pingRedis(): Promise<boolean> {
  try {
    const result = await getRedis().ping();
    return result === "PONG";
  } catch {
    return false;
  }
}
