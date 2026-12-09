/** Compact size for file rows, e.g. `41.06KB`. */
export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return "0B";
  if (bytes < 1024) return `${Math.round(bytes)}B`;

  const units = ["KB", "MB", "GB", "TB"];
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value.toFixed(2)}${units[unit]}`;
}

/** Spaced size for sentences. Exact mebibyte/gibibyte values drop the decimals. */
export function formatBytesLabel(bytes: number): string {
  const gibibyte = 1024 * 1024 * 1024;
  const mebibyte = 1024 * 1024;
  if (bytes > 0 && bytes % gibibyte === 0) return `${bytes / gibibyte} GB`;
  if (bytes > 0 && bytes % mebibyte === 0 && bytes >= mebibyte) return `${bytes / mebibyte} MB`;
  return formatBytes(bytes);
}
