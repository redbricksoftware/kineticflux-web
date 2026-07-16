import { RefreshCw, AlertTriangle } from 'lucide-react';
import type { DriftSeverity } from '@/lib/drift/deriveDriftSeverity';

interface Props {
  severity: Exclude<DriftSeverity, 'none'>;
  count: number;
  /** Pre-translated label ("Updates" / "Breaking" / "Publish pending"). */
  label: string;
  title?: string;
}

const OUTER: Record<Props['severity'], string> = {
  breaking: 'text-red-700 dark:text-red-300',
  updates: 'text-orange-700 dark:text-orange-300',
  'publish-pending': 'text-muted-foreground',
};

const CHIP: Record<Props['severity'], string> = {
  breaking: 'bg-red-100 dark:bg-red-900/40 text-red-700 dark:text-red-300',
  updates: 'bg-orange-100 dark:bg-orange-900/40 text-orange-700 dark:text-orange-300',
  'publish-pending': 'bg-muted text-muted-foreground',
};

/**
 * Inline drift badge for the Flows list. Colors match the canvas "Updates" pill
 * by convention (breaking=red, updates=orange, publish-pending=muted). Severity
 * itself comes from the shared deriveDriftSeverity so list and canvas can't disagree.
 */
export function DriftChip({ severity, count, label, title }: Props) {
  return (
    <span
      data-testid="drift-chip"
      data-severity={severity}
      title={title ?? label}
      className={`inline-flex items-center gap-1 whitespace-nowrap text-xs font-medium ${OUTER[severity]}`}
    >
      {severity === 'breaking' ? <AlertTriangle size={12} aria-hidden="true" /> : <RefreshCw size={12} aria-hidden="true" />}
      {label}
      {severity !== 'publish-pending' && <span className={`ml-0.5 rounded px-1 ${CHIP[severity]}`}>{count}</span>}
    </span>
  );
}
