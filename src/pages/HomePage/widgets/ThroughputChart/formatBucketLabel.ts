import { TimeRangeENUM } from '@kineticflux/shared-dto/enums/index';

export function formatBucketLabel(iso: string, range: TimeRangeENUM): string {
  const d = new Date(iso);
  if (range === TimeRangeENUM.LAST_1H) return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  if (range === TimeRangeENUM.LAST_24H) return d.toLocaleTimeString([], { hour: '2-digit' });
  // svc cuts the days at midnight UTC, as the heatmap shows them.
  return d.toLocaleDateString([], { month: 'short', day: 'numeric', timeZone: 'UTC' });
}
