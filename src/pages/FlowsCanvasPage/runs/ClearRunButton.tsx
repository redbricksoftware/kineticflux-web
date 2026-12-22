import { X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { IconButton } from '@/components/ui';
import { CANVAS_TERMINAL_RUN_STATUSES } from '@/lib/runStatus';
import { useRunNodeStatusContext } from './RunEventsContext';

/** Puts a finished run away. Until then, or the next run, its statuses, errors, outputs and logs stay on the canvas. */
export function ClearRunButton({ onClear }: { onClear: () => void }) {
  const { t } = useTranslation('canvas');
  const { runStatus } = useRunNodeStatusContext();
  if (!CANVAS_TERMINAL_RUN_STATUSES.has(runStatus)) return null;
  return (
    <IconButton title={t('run.clear')} aria-label={t('run.clear')} onClick={onClear}>
      <X size={14} />
    </IconButton>
  );
}
