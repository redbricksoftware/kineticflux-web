import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { RefreshCw } from 'lucide-react';
import type { FlowRun } from '@kineticflux/shared-dto/dist/runs/flowRun.entity';

interface Props {
  flowRun: FlowRun;
  onRefresh: () => void;
}

function elapsed(startedAt: string | Date | null | undefined): string {
  if (!startedAt) return '0:00';
  const ms = Date.now() - new Date(startedAt).getTime();
  const total = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function RunInProgressState({ flowRun, onRefresh }: Props) {
  const { t } = useTranslation('runs');
  // Force a re-render every second so the elapsed counter ticks even when
  // background polling returns reference-identical run state (TanStack
  // Query's structural sharing collapses unchanged payloads to the same
  // object, so the parent re-render alone is not enough).
  const [, setTick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setTick((n) => n + 1), 1000);
    return () => clearInterval(id);
  }, []);

  return (
    <div className="flex h-full flex-col items-center justify-center gap-3 p-8">
      <RefreshCw className="h-6 w-6 animate-spin text-muted-fg" aria-hidden />
      <p className="text-sm font-semibold text-fg">{t('inspect.inProgress.title')}</p>
      <p className="font-mono text-xs text-muted-fg">
        {t('inspect.inProgress.status', { status: flowRun.status })} · {elapsed(flowRun.startedAt ?? flowRun.enqueuedAt)}
      </p>
      <button
        type="button"
        onClick={onRefresh}
        className="rounded-md border border-border bg-background px-3 py-1.5 text-sm font-medium text-foreground hover:bg-accent"
      >
        {t('inspect.inProgress.refreshNow')}
      </button>
    </div>
  );
}
