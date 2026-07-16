export type DriftSeverity = 'breaking' | 'updates' | 'publish-pending' | 'none';

export interface DriftCounts {
  draftCount: number;
  publishedCount: number;
  publishedBreaking: boolean;
}

/**
 * Single source of truth for drift severity, shared by the canvas "Updates"
 * pill (UpdateComponentsButton) and the Flows-list badge/rollup. Order matters:
 * a breaking change on the RUNNING (published) version is the most urgent state.
 */
export function deriveDriftSeverity({ draftCount, publishedCount, publishedBreaking }: DriftCounts): { severity: DriftSeverity; count: number } {
  if (publishedBreaking) return { severity: 'breaking', count: publishedCount };
  if (draftCount > 0) return { severity: 'updates', count: draftCount };
  if (publishedCount > 0) return { severity: 'publish-pending', count: publishedCount };
  return { severity: 'none', count: 0 };
}
