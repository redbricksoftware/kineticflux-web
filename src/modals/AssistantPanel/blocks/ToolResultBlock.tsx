import { Check } from 'lucide-react';
import { useTranslation } from 'react-i18next';

export function ToolResultBlock({ result }: { result: unknown }) {
  const { t } = useTranslation('assist');
  return (
    <details className="my-1.5 rounded-md border border-border bg-muted/40 px-2 py-1 text-xs text-muted-fg">
      <summary className="flex cursor-pointer items-center gap-1.5 font-medium">
        <Check size={12} aria-hidden="true" />
        <span>{t('panel.thread.toolResult')}</span>
      </summary>
      <pre className="mt-1 max-h-48 overflow-auto rounded bg-bg p-2 text-[10px] text-fg">
        {JSON.stringify(result, null, 2)}
      </pre>
    </details>
  );
}
