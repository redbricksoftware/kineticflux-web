import { useNavigate } from 'react-router';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import { AlertCircle, AlertTriangle, CheckCircle2, Info, OctagonAlert } from 'lucide-react';
import type { DashboardAlertDTO } from '@kineticflux/shared-dto/dashboard/dashboardAlert.dto';
import { AlertSeverityENUM } from '@kineticflux/shared-dto/enums/index';
import { cn } from '@/lib/utils';
import { formatRelativeTime } from '@/lib/format/relativeTime';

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

interface Props {
  alert: DashboardAlertDTO;
}

const FLOW_FAILED_RE = /^Flow "(.+)" failed$/;
const FLOW_RECOVERED_RE = /^Flow "(.+)" recovered$/;
const FLOW_TIMED_OUT_RE = /^Flow "(.+)" timed out$/;

function formatAlertTitle(title: string, t: TFunction<'common'>): string {
  const failed = FLOW_FAILED_RE.exec(title);
  if (failed) return t('dashboard.alerts.flowFailed', { name: failed[1] });
  const recovered = FLOW_RECOVERED_RE.exec(title);
  if (recovered) return t('dashboard.alerts.flowRecovered', { name: recovered[1] });
  const timedOut = FLOW_TIMED_OUT_RE.exec(title);
  if (timedOut) return t('dashboard.alerts.flowTimedOut', { name: timedOut[1] });
  return title;
}

/**
 * Single row in RecentAlerts. Click → /logs?runId=<id> when sourceRunId
 * present (per spec §5.A widget 5). Otherwise no-op.
 */
export function AlertRow({ alert }: Props) {
  const nav = useNavigate();
  const { t } = useTranslation('common');
  const { icon: Icon, color } = SEVERITY_ICON[alert.severity] ?? FALLBACK_VISUAL;
  const clickable = Boolean(alert.sourceRunId);
  const title = formatAlertTitle(alert.title, t);
  // ageMs is elapsed milliseconds since the alert fired. Pass -ageMs as ts
  // and 0 as now so that deltaMs = ts - now = -ageMs (a past instant).
  // This avoids calling the impure Date.now() during render.
  const ageLabel = formatRelativeTime(-alert.ageMs, t, 0);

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
      <p className="flex-1 truncate text-fg">{title}</p>
      <span className="shrink-0 text-xs text-muted-fg">{ageLabel}</span>
    </div>
  );
}
