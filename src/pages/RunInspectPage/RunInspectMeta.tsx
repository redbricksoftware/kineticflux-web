import { useTranslation } from 'react-i18next';
import type { FlowRun } from '@kineticflux/shared-dto/runs/flowRun.entity';
import { RunTriggerENUM } from '@kineticflux/shared-dto/enums/flowRun.enum';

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
};

function formatTime(date: Date | string | null | undefined): string {
  if (!date) return '—';
  const d = typeof date === 'string' ? new Date(date) : date;
  return d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

function computeDuration(run: FlowRun): string {
  if (!run.startedAt) return '—';
  const start = new Date(run.startedAt).getTime();
  const end = run.finishedAt ? new Date(run.finishedAt).getTime() : Date.now();
  const s = (end - start) / 1000;
  return `${s.toFixed(1)}s`;
}

export interface RunInspectMetaProps {
  run: FlowRun;
  flowVersionNumber?: number | null;
  currentPublishedVersionNumber?: number | null;
  flowDeleted?: boolean;
}

export function RunInspectMeta({ run, flowVersionNumber, currentPublishedVersionNumber, flowDeleted }: RunInspectMetaProps) {
  const { t } = useTranslation('runs');
  const trigger = t(TRIGGER_KEYS[run.triggeredBy], { defaultValue: run.triggeredBy });

  const showVersion = flowVersionNumber != null;
  const showDrift = showVersion
    && currentPublishedVersionNumber != null
    && flowVersionNumber !== currentPublishedVersionNumber
    && !flowDeleted;

  return (
    <div className="flex shrink-0 items-center gap-3 border-b border-border bg-card-bg px-4 py-1.5 text-[11px] text-muted-fg">
      <span>
        <span className="font-medium text-fg">{t('inspect.meta.triggeredBy')}</span> {trigger}
      </span>
      <span className="text-border" aria-hidden="true">·</span>
      <span>
        <span className="font-medium text-fg">{t('inspect.meta.startedAt')}</span>{' '}
        {formatTime(run.startedAt)}
      </span>
      <span className="text-border" aria-hidden="true">·</span>
      <span>
        <span className="font-medium text-fg">{t('inspect.meta.completedAt')}</span>{' '}
        {formatTime(run.finishedAt)}
      </span>
      <span className="text-border" aria-hidden="true">·</span>
      <span>
        <span className="font-medium text-fg">{t('inspect.meta.duration')}</span>{' '}
        {computeDuration(run)}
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
    </div>
  );
}
