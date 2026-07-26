import { useTranslation } from 'react-i18next';
import { redactRunText } from '../../redactRunOutput';
import type { ContentBlockRendererProps } from './types';

export const ErrorRenderer: React.FC<ContentBlockRendererProps> = ({ block }) => {
  const { t } = useTranslation('runs');
  if (block.type !== 'error') return null;
  // Reason keys map to i18n keys: 'cancelled' | 'parsing-error' | 'tool-error' | 'unknown'
  const reasonI18nKey = `steps.block.error.${block.reason}` as const;
  return (
    <div className="border-l-2 border-red-500 pl-3 py-2">
      <div className="text-xs text-red-500">{t(reasonI18nKey)}</div>
      {/* WEB-SEC-019 DiD — a failing connector's error text is a prime place for
          a key-bearing URL or an echoed Authorization value to land, and unlike
          error.redactedStack it is NOT redacted server-side (W4.4 review #35). */}
      <div className="text-sm text-fg mt-0.5">{redactRunText(block.message)}</div>
    </div>
  );
};
