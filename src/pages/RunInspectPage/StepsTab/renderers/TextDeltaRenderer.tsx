import { memo } from 'react';
import { useTranslation } from 'react-i18next';
import type { ContentBlockRendererProps } from './types';
import { redactRunText } from '@/lib/redactRunOutput';

export const TextDeltaRenderer: React.FC<ContentBlockRendererProps> = memo(function TextDeltaRenderer({ block }) {
  const { t } = useTranslation('runs');
  if (block.type !== 'text-delta') return null;
  return (
    <div className="border-l-2 border-blue-500 pl-3 py-2">
      <div className="text-xs text-blue-500">{t('steps.block.textDelta.streaming')}</div>
      {/* WEB-SEC-019 DiD — svc is authoritative; this is a belt-and-suspenders
          client-side redaction pass over freeform streamed text, see
          redactRunOutput.ts. KNOWN RESIDUAL: a secret split across two SSE
          text-delta chunks escapes this per-block scan (each block only
          sees its own chunk) — accepted, not fixed here; the authoritative
          fix is svc-side W4.R (SEC-207/SEC-222), which redacts the whole
          step-trace text server-side before it's ever chunked. */}
      <div className="text-sm whitespace-pre-wrap">{redactRunText(block.text)}</div>
    </div>
  );
});
