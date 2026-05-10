import type { FlowRun } from '@kineticflux/shared-dto/dist/runs/flowRun.entity';
import { RunTriggerENUM } from '@kineticflux/shared-dto/dist/shared/enums/flowRun.enum';

const TRIGGER_LABELS: Record<RunTriggerENUM, string> = {
  [RunTriggerENUM.WEBHOOK]:      'Webhook',
  [RunTriggerENUM.API]:          'API',
  [RunTriggerENUM.SCHEDULE]:     'Schedule',
  [RunTriggerENUM.MANUAL_UI]:    'Manual',
  [RunTriggerENUM.MANUAL_RERUN]:  'Rerun',
  [RunTriggerENUM.MCP]:           'MCP',
  [RunTriggerENUM.TEMPLATE_TEST]: 'Template test',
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

interface RunInspectMetaProps {
  run: FlowRun;
}

export function RunInspectMeta({ run }: RunInspectMetaProps) {
  const trigger = TRIGGER_LABELS[run.triggeredBy] ?? run.triggeredBy;

  return (
    <div className="flex shrink-0 items-center gap-3 border-b border-border bg-card-bg px-4 py-1.5 text-[11px] text-muted-fg">
      <span>
        <span className="font-medium text-fg">Triggered by</span> {trigger}
      </span>
      <span className="text-border">·</span>
      <span>
        <span className="font-medium text-fg">Started</span>{' '}
        {formatTime(run.startedAt)}
      </span>
      <span className="text-border">·</span>
      <span>
        <span className="font-medium text-fg">Finished</span>{' '}
        {formatTime(run.finishedAt)}
      </span>
      <span className="text-border">·</span>
      <span>
        <span className="font-medium text-fg">Duration</span>{' '}
        {computeDuration(run)}
      </span>
    </div>
  );
}
