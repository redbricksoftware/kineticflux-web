import { useTranslation } from 'react-i18next';

interface ModeToggleProps {
  mode: 'manual' | 'ai';
  onChange: (mode: 'manual' | 'ai') => void;
}

export function ModeToggle({ mode, onChange }: ModeToggleProps) {
  const { t } = useTranslation('canvas');

  return (
    <div className="inline-flex rounded-md border border-zinc-200 dark:border-zinc-700 overflow-hidden">
      {/* eslint-disable-next-line no-restricted-syntax -- aria-pressed segmented control (Manual/AI); no intent toggle variant for segmented button groups */}
      <button
        type="button"
        onClick={() => onChange('manual')}
        className={[
          'px-3 py-1.5 text-sm font-medium transition-colors',
          mode === 'manual'
            ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 shadow-sm'
            : 'bg-zinc-50 dark:bg-zinc-900 text-zinc-500 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800',
        ].join(' ')}
        aria-pressed={mode === 'manual'}
      >
        {t('dataMapper.modeManual')}
      </button>
      {/* eslint-disable-next-line no-restricted-syntax -- aria-pressed segmented control (Manual/AI); no intent toggle variant for segmented button groups */}
      <button
        type="button"
        onClick={() => onChange('ai')}
        className={[
          'px-3 py-1.5 text-sm font-medium transition-colors',
          mode === 'ai'
            ? 'bg-purple-600 text-white shadow-sm'
            : 'bg-zinc-50 dark:bg-zinc-900 text-zinc-500 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800',
        ].join(' ')}
        aria-pressed={mode === 'ai'}
      >
        {t('dataMapper.modeAi')}
      </button>
    </div>
  );
}
