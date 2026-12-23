import { useTranslation } from 'react-i18next';
import type { ContentBlockRendererProps } from './types';
import { redactToolPayload } from '@/lib/redactRunOutput';

/**
 * Rendered when the block.type is not one of the 5 first-class types.
 * Visible degradation — never silently drops unknown blocks.
 */
export const UnknownTypeFallback: React.FC<ContentBlockRendererProps> = ({ block }) => {
  const { t } = useTranslation('runs');
  return (
    <div className="border-l-2 border-gray-400 pl-3 py-2">
      <div className="text-xs text-muted-fg">
        {t('steps.customFallback.heading', { hint: (block as { type: string }).type })}
      </div>
      <pre className="text-xs font-mono mt-1 rounded bg-muted/40 p-1.5 max-h-40 overflow-auto">
        {/* WEB-SEC-019 DiD — svc is authoritative; this is a belt-and-suspenders
            client-side redaction pass (key + value shape — this is a raw,
            unrecognized block whose shape/keys we don't control), see
            redactRunOutput.ts */}
        {JSON.stringify(redactToolPayload(block), null, 2)}
      </pre>
    </div>
  );
};

/**
 * Rendered when block.type === 'custom' but no renderer is registered for block.rendererHint.
 * Shows raw payload + Copy JSON button for debugging.
 */
export const UnknownHintFallback: React.FC<ContentBlockRendererProps> = ({ block }) => {
  const { t } = useTranslation('runs');
  if (block.type !== 'custom') return null;

  // WEB-SEC-019 DiD — redact once and reuse for both display and the copy
  // action, so "Copy JSON" can never leak more than the DOM already shows.
  // Key + value shape: the payload's keys are vendor/LLM-controlled.
  const redactedPayloadText = JSON.stringify(redactToolPayload(block.payload), null, 2);

  const handleCopy = () => {
    void navigator.clipboard.writeText(redactedPayloadText);
  };

  return (
    <div className="border-l-2 border-gray-400 pl-3 py-2">
      <div className="text-xs text-muted-fg">
        {t('steps.customFallback.heading', { hint: block.rendererHint })}
      </div>
      <pre className="text-xs font-mono mt-1 rounded bg-muted/40 p-1.5 max-h-40 overflow-auto">
        {redactedPayloadText}
      </pre>
      {/* eslint-disable-next-line no-restricted-syntax -- text-link style copy action (underline/hover:no-underline); CancelButton (plain) does not produce an underlined text link */}
      <button
        type="button"
        onClick={handleCopy}
        className="mt-1 text-xs text-primary underline hover:no-underline"
      >
        {t('steps.customFallback.copyJson')}
      </button>
    </div>
  );
};
