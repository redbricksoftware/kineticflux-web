import { useNavigate } from 'react-router';
import { AlertCircle, AlertTriangle, CheckCircle2, Info, OctagonAlert } from 'lucide-react';
import type { DashboardAlertDTO } from '@kineticflux/shared-dto/dist/dashboard/dashboardAlert.dto';
import { AlertSeverityENUM } from '@kineticflux/shared-dto/dist/shared/enums';
import { cn } from '@/lib/utils';

interface SeverityVisual {
  icon: typeof OctagonAlert;
  color: string;
}

const SEVERITY_ICON: Record<AlertSeverityENUM, SeverityVisual> = {
  [AlertSeverityENUM.CRITICAL]: { icon: OctagonAlert, color: 'text-red-700 dark:text-red-300' },
  [AlertSeverityENUM.ERROR]: { icon: AlertCircle, color: 'text-red-600 dark:text-red-400' },
  [AlertSeverityENUM.WARNING]: { icon: AlertTriangle, color: 'text-amber-600 dark:text-amber-400' },
  [AlertSeverityENUM.INFO]: { icon: Info, color: 'text-blue-600 dark:text-blue-400' },
  [AlertSeverityENUM.SUCCESS]: { icon: CheckCircle2, color: 'text-green-600 dark:text-green-400' },
};

const FALLBACK_VISUAL: SeverityVisual = SEVERITY_ICON[AlertSeverityENUM.INFO];

function ageLabel(ms: number): string {
  if (ms < 60_000) return `${Math.floor(ms / 1000)}s ago`;
  if (ms < 60 * 60_000) return `${Math.floor(ms / 60_000)}m ago`;
  if (ms < 24 * 60 * 60_000) return `${Math.floor(ms / (60 * 60_000))}h ago`;
  return `${Math.floor(ms / (24 * 60 * 60_000))}d ago`;
}

interface Props {
  alert: DashboardAlertDTO;
}

/**
 * Single row in RecentAlerts. Click → /logs?runId=<id> when sourceRunId
 * present (per spec §5.A widget 5). Otherwise no-op.
 */
export function AlertRow({ alert }: Props) {
  const nav = useNavigate();
  const { icon: Icon, color } = SEVERITY_ICON[alert.severity] ?? FALLBACK_VISUAL;
  const clickable = Boolean(alert.sourceRunId);

  const onClick = () => {
    if (alert.sourceRunId) {
      nav(`/logs?runId=${encodeURIComponent(alert.sourceRunId)}`);
    }
  };

  return (
    <div
      role={clickable ? 'button' : undefined}
      tabIndex={clickable ? 0 : -1}
      onClick={clickable ? onClick : undefined}
      onKeyDown={clickable ? (e) => { if (e.key === 'Enter') onClick(); } : undefined}
      className={cn(
        'flex items-center gap-3 border-b border-border px-2 py-2 text-sm last:border-0',
        clickable && 'cursor-pointer transition-colors hover:bg-muted',
      )}
    >
      <Icon size={16} className={cn('shrink-0', color)} />
      <p className="flex-1 truncate text-fg">{alert.title}</p>
      <span className="shrink-0 text-xs text-muted-fg">{ageLabel(alert.ageMs)}</span>
    </div>
  );
}
