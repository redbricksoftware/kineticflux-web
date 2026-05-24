import { useTranslation } from 'react-i18next';
import type { ContentBlockRendererProps } from './types';

export const ErrorRenderer: React.FC<ContentBlockRendererProps> = ({ block }) => {
  const { t } = useTranslation('runs');
  if (block.type !== 'error') return null;
  // Reason keys map to i18n keys: 'cancelled' | 'parsing-error' | 'tool-error' | 'unknown'
  const reasonI18nKey = `steps.block.error.${block.reason}` as const;
  return (
    <div className="border-l-2 border-red-500 pl-3 py-2">
      <div className="text-xs text-red-500">{t(reasonI18nKey)}</div>
      <div className="text-sm text-fg mt-0.5">{block.message}</div>
    </div>
  );
};
