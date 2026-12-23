type TimingSafeSubtleCrypto = SubtleCrypto & {
  timingSafeEqual(a: ArrayBuffer, b: ArrayBuffer): boolean;
};

export async function ticketsMatch(expected: string, provided: string): Promise<boolean> {
  const encoder = new TextEncoder();
  const [left, right] = await Promise.all([
    crypto.subtle.digest("SHA-256", encoder.encode(expected)),
    crypto.subtle.digest("SHA-256", encoder.encode(provided)),
  ]);
  return (crypto.subtle as TimingSafeSubtleCrypto).timingSafeEqual(left, right);
}
