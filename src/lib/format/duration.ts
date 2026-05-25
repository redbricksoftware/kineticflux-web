/**
 * Format a pg-bigint string of milliseconds as "h:mm:ss", or
 * "Dd h:mm:ss" when the duration is >= 1 day. BigInt math throughout.
 */
export function formatDurationMs(ms: string): string {
  const total = BigInt(ms);
  const totalSeconds = total / 1000n;
  const days = totalSeconds / 86400n;
  const rem = totalSeconds % 86400n;
  const hours = rem / 3600n;
  const minutes = (rem % 3600n) / 60n;
  const seconds = rem % 60n;
  const hms = `${hours}:${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
  return days > 0n ? `${days}d ${hms}` : hms;
}
