import { useTranslation } from 'react-i18next';
import type { FlowRun } from '@kineticflux/shared-dto/runs/flowRun.entity';
import { RunTriggerENUM } from '@kineticflux/shared-dto/enums/flowRun.enum';
import { useDroppedUsage } from '@/api/runs/useDroppedUsage';

const TRIGGER_KEYS: Record<RunTriggerENUM, string> = {
  [RunTriggerENUM.WEBHOOK]:       'trigger.webhook',
  [RunTriggerENUM.API]:           'trigger.api',
  [RunTriggerENUM.SCHEDULE]:      'trigger.schedule',
  [RunTriggerENUM.MANUAL_UI]:     'trigger.manual',
  [RunTriggerENUM.MANUAL_RERUN]:  'trigger.manualRerun',
  [RunTriggerENUM.MCP]:           'trigger.mcp',
  [RunTriggerENUM.TEMPLATE_TEST]: 'trigger.templateTest',
  [RunTriggerENUM.POLLING]:       'trigger.polling',
  [RunTriggerENUM.ASSIST]:        'trigger.assist',
  [RunTriggerENUM.STREAMING]:     'trigger.streaming',
};

function formatTime(date: Date | string | null | undefined, locale: string): string {
  if (!date) return '—';
  const d = typeof date === 'string' ? new Date(date) : date;
  return d.toLocaleTimeString(locale || undefined, { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

function computeDuration(run: FlowRun, locale: string): string {
  // web-29-F3: RunInspectMeta has no timer, so Date.now() as the fallback for
  // a running run would show a frozen (stale) duration. RunInspectPage only
  // renders this component after the terminal-status guard anyway, so
  // finishedAt is always set at the real call site. Return '—' for the
  // not-yet-finished edge case so we don't silently show stale data.
  if (!run.startedAt || !run.finishedAt) return '—';
  const start = new Date(run.startedAt).getTime();
  const end = new Date(run.finishedAt).getTime();
  const ms = Math.max(0, end - start);
  if (ms < 1000) {
    return `${new Intl.NumberFormat(locale || undefined).format(Math.round(ms))}ms`;
  }
  return `${new Intl.NumberFormat(locale || undefined, { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(ms / 1000)}s`;
}

export interface RunInspectMetaProps {
  orgId: string;
  run: FlowRun;
  flowVersionNumber?: number | null;
  currentPublishedVersionNumber?: number | null;
  flowDeleted?: boolean;
}

export function RunInspectMeta({ orgId, run, flowVersionNumber, currentPublishedVersionNumber, flowDeleted }: RunInspectMetaProps) {
  const { t, i18n } = useTranslation('runs');
  const locale = i18n.language;
  const trigger = t(TRIGGER_KEYS[run.triggeredBy], { defaultValue: run.triggeredBy });

  const showVersion = flowVersionNumber != null;
  const showDrift = showVersion
    && currentPublishedVersionNumber != null
    && flowVersionNumber !== currentPublishedVersionNumber
    && !flowDeleted;

  const { data: droppedUsage } = useDroppedUsage(orgId, run.flowRunId);
  const showDroppedUsage = droppedUsage !== undefined && droppedUsage.length > 0;

  return (
    <div className="flex shrink-0 items-center gap-3 border-b border-border bg-card-bg px-4 py-1.5 text-[11px] text-muted-fg">
      <span>
        <span className="font-medium text-fg">{t('inspect.meta.triggeredBy')}</span> {trigger}
      </span>
      <span className="text-border" aria-hidden="true">·</span>
      <span>
        <span className="font-medium text-fg">{t('inspect.meta.startedAt')}</span>{' '}
        {formatTime(run.startedAt, locale)}
      </span>
      <span className="text-border" aria-hidden="true">·</span>
      <span>
        <span className="font-medium text-fg">{t('inspect.meta.completedAt')}</span>{' '}
        {formatTime(run.finishedAt, locale)}
      </span>
      <span className="text-border" aria-hidden="true">·</span>
      <span>
        <span className="font-medium text-fg">{t('inspect.meta.duration')}</span>{' '}
        {computeDuration(run, locale)}
      </span>
      {showVersion && (
        <>
          <span className="text-border" aria-hidden="true">·</span>
          <span data-testid="run-version-field">
            <span className="font-medium text-fg">{t('inspect.meta.flowVersion')}</span>{' '}
            {t('inspect.meta.flowVersionValue', { version: flowVersionNumber })}
            {showDrift && (
              <span className="ml-1 text-muted-fg">
                {t('inspect.meta.flowVersionCurrent', { version: currentPublishedVersionNumber })}
              </span>
            )}
          </span>
        </>
      )}
      {showDroppedUsage && (
        <>
          <span className="text-border" aria-hidden="true">·</span>
          <span
            data-testid="run-dropped-usage-pill"
            className="text-amber-500"
            title={t('droppedUsage.pill.tooltip', { count: droppedUsage.length })}
          >
            ⚠ {t('droppedUsage.pill.label')}
          </span>
        </>
      )}
    </div>
  );
}
