import React from 'react';
import { useTranslation } from 'react-i18next';

export interface ReusePromptPanelProps {
  reusable: string[];
  mustReExecute: string[];
  lastRunAt: string;
  onChoose: (strategy: 'REUSE' | 'RERUN_ALL') => void;
}

function relativeTime(iso: string): string {
  const ms = Date.now() - new Date(iso).getTime();
  if (ms < 60_000) return 'just now';
  if (ms < 3_600_000) return `${Math.floor(ms / 60_000)} min ago`;
  if (ms < 86_400_000) return `${Math.floor(ms / 3_600_000)} h ago`;
  return `${Math.floor(ms / 86_400_000)} d ago`;
}

export function ReusePromptPanel(props: ReusePromptPanelProps): React.JSX.Element {
  const { t } = useTranslation('canvas');
  const total = props.reusable.length + props.mustReExecute.length;
  return (
    <div className="rounded-md border border-slate-200 p-3 text-sm">
      <p className="mb-2">
        {t('run.reusePrompt.reuse_count', {
          reusable: props.reusable.length,
          total,
          when: relativeTime(props.lastRunAt),
        })}
      </p>
      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => props.onChoose('REUSE')}
          className="inline-flex items-center rounded-md bg-indigo-600 px-3 py-1.5 text-white"
        >
          {t('run.reusePrompt.reuse')}
        </button>
        <button
          type="button"
          onClick={() => props.onChoose('RERUN_ALL')}
          className="inline-flex items-center rounded-md border border-slate-300 px-3 py-1.5"
        >
          {t('run.reusePrompt.rerunAll')}
        </button>
      </div>
    </div>
  );
}
