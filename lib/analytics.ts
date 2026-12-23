import { waitUntil } from "cloudflare:workers";

export type AnalyticsEventName =
  | "share_created"
  | "share_completed"
  | "share_revealed"
  | "share_expired_cleaned"
  | "file_downloaded";

export type ShareKind = "text" | "file";

export type AnalyticsPayload = {
  event: AnalyticsEventName;
  shareType: ShareKind;
  ttlSeconds?: number;
  fileCount?: number;
  totalBytes?: number;
  country?: string;
};

type AnalyticsEnv = {
  ANALYTICS?: AnalyticsEngineDataset;
};

export function ttlBucket(ttlSeconds: number | undefined): string {
  if (typeof ttlSeconds !== "number" || !Number.isFinite(ttlSeconds) || ttlSeconds <= 0) {
    return "unknown";
  }
  if (ttlSeconds <= 2 * 3600) return "1h";
  if (ttlSeconds <= 2 * 86400) return "1d";
  if (ttlSeconds <= 8 * 86400) return "1w";
  return "unknown";
}

export function sizeBucket(totalBytes: number | undefined): string {
  if (!totalBytes || totalBytes <= 0) return "none";
  if (totalBytes < 1024 * 1024) return "lt_1mb";
  if (totalBytes < 10 * 1024 * 1024) return "lt_10mb";
  if (totalBytes < 100 * 1024 * 1024) return "lt_100mb";
  return "lt_1gb";
}

export function buildDataPoint(payload: AnalyticsPayload): AnalyticsEngineDataPoint {
  const country =
    typeof payload.country === "string" && /^[A-Z]{2}$/.test(payload.country)
      ? payload.country
      : "unknown";

  return {
    indexes: [payload.event],
    blobs: [
      payload.event,
      payload.shareType,
      ttlBucket(payload.ttlSeconds),
      sizeBucket(payload.totalBytes),
      country,
    ],
    doubles: [payload.fileCount ?? 0],
  };
}

export function trackEvent(bindings: AnalyticsEnv | undefined, payload: AnalyticsPayload): void {
  try {
    const dataset = bindings?.ANALYTICS;
    if (!dataset || typeof dataset.writeDataPoint !== "function") return;
    const point = buildDataPoint(payload);
    const write = Promise.resolve().then(() => {
      dataset.writeDataPoint(point);
    });
    try {
      waitUntil(write);
    } catch {
      void write.catch(() => undefined);
    }
  } catch {
    // Analytics must never break a request.
  }
}
