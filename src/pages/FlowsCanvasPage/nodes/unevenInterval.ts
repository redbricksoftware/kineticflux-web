/** How many of a unit the next bigger one has. Within it a schedule begins anew. */
const SLOTS: Record<string, number> = { seconds: 60, minutes: 60, hourly: 24 };

/**
 * An interval at which a schedule cannot run evenly, and those at which it can. svc refuses to publish it
 * (evenStep in shared-dto's scheduleTriggerConfig.ts): every 45 minutes would be at :00, :45, :00.
 */
export function unevenIntervalOf(data: Record<string, unknown>): { unit: string; interval: number; even: string } | undefined {
  const unit = typeof data.frequency === 'string' ? data.frequency : '';
  const slots = SLOTS[unit];
  const interval = Math.floor(Number(data.interval));
  if (!slots || !(interval > 1) || (slots % interval === 0 && interval !== slots)) return undefined;
  const even = Array.from({ length: slots - 1 }, (_, i) => i + 1).filter((n) => slots % n === 0);
  return { unit, interval, even: even.join(', ') };
}
