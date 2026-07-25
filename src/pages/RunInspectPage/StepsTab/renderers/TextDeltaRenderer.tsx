import { useTranslation } from 'react-i18next';
import type { ContentBlockRendererProps } from './types';
import { redactRunText } from '../../redactRunOutput';

export const TextDeltaRenderer: React.FC<ContentBlockRendererProps> = ({ block }) => {
  const { t } = useTranslation('runs');
  if (block.type !== 'text-delta') return null;
  return (
    <div className="border-l-2 border-blue-500 pl-3 py-2">
      <div className="text-xs text-blue-500">{t('steps.block.textDelta.streaming')}</div>
      {/* WEB-SEC-019 DiD — svc is authoritative; this is a belt-and-suspenders
          client-side redaction pass over freeform streamed text, see redactRunOutput.ts */}
      <div className="text-sm whitespace-pre-wrap">{redactRunText(block.text)}</div>
    </div>
  );
};
