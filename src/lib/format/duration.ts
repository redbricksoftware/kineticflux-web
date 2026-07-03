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

/**
 * Format a duration in milliseconds as a compact, human-readable string —
 * the consolidated target for the hand-rolled `formatMs` / `formatDuration`
 * helpers scattered across pages (DashboardPage, FailedRunsPage,
 * RunHistoryTab, LogsPage). Shape, by magnitude:
 *
 *   < 1s            → "850ms"
 *   < 60s           → "12.3s"   (1 fractional digit)
 *   < 60m           → "3m 7s"   (whole seconds; "5m" when seconds round to 0)
 *   < 24h           → "2h 5m"   (whole minutes; "2h" when minutes are 0)
 *   >= 24h          → "1d 3h"   (whole hours; "1d" when hours are 0)
 *
 * Locale-independent on purpose: these are terse numeric+unit labels, not
 * sentences, and the unit letters are universal. Negative input clamps to 0.
 * For the clock-style "h:mm:ss" rendering, use {@link formatDurationMs}.
 */
export function formatDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '0ms';

  if (ms < 1000) return `${Math.round(ms)}ms`;

  const totalSeconds = ms / 1000;
  if (totalSeconds < 60) {
    // Round to one decimal first; a value like 59.96s rounds to 60.0s, which
    // must carry into "1m" rather than render an out-of-range "60.0s".
    const rounded = Math.round(totalSeconds * 10) / 10;
    if (rounded < 60) return `${rounded.toFixed(1)}s`;
    return '1m';
  }

  // Round to whole seconds BEFORE deriving minutes so a remainder that rounds
  // up to 60 carries into the next minute instead of rendering "…m 60s".
  const roundedSeconds = Math.round(totalSeconds);
  const totalMinutes = Math.floor(roundedSeconds / 60);
  if (totalMinutes < 60) {
    const secs = roundedSeconds % 60;
    return secs > 0 ? `${totalMinutes}m ${secs}s` : `${totalMinutes}m`;
  }

  const totalHours = Math.floor(totalMinutes / 60);
  if (totalHours < 24) {
    const mins = totalMinutes % 60;
    return mins > 0 ? `${totalHours}h ${mins}m` : `${totalHours}h`;
  }

  const days = Math.floor(totalHours / 24);
  const hours = totalHours % 24;
  return hours > 0 ? `${days}d ${hours}h` : `${days}d`;
}
