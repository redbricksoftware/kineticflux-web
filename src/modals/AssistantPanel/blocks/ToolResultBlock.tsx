import { Check } from 'lucide-react';
import { useTranslation } from 'react-i18next';

export function ToolResultBlock({ result }: { result: unknown }) {
  const { t } = useTranslation('assist');
  return (
    <details className="text-xs text-gray-500 border-l-2 pl-2 my-1">
      <summary className="flex items-center gap-1">
        <Check size={12} aria-hidden="true" />
        {t('panel.thread.toolResult')}
      </summary>
      <pre className="text-[10px] max-h-48 overflow-auto">{JSON.stringify(result, null, 2)}</pre>
    </details>
  );
}
