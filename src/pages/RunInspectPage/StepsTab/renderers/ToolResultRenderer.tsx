import { memo } from 'react';
import { useTranslation } from 'react-i18next';
import type { ContentBlockRendererProps } from './types';
import { redactToolPayload } from '@/lib/redactRunOutput';

export const ToolResultRenderer: React.FC<ContentBlockRendererProps> = memo(function ToolResultRenderer({ block }) {
  const { t } = useTranslation('runs');
  if (block.type !== 'tool-result') return null;
  const isError = block.isError === true;
  return (
    <div className={`border-l-2 pl-3 py-2 ${isError ? 'border-red-500' : 'border-green-500'}`}>
      <div className={`text-xs ${isError ? 'text-red-500' : 'text-green-500'}`}>
        {isError
          ? t('steps.block.toolResult.error')
          : t('steps.block.toolResult.received', { duration: block.durationMs ?? 0 })}
      </div>
      {block.output !== undefined && block.output !== null && (
        <pre className="text-xs font-mono mt-1 rounded bg-muted/40 p-1.5 max-h-40 overflow-auto">
          {/* WEB-SEC-019 DiD — svc is authoritative; this is a belt-and-suspenders
              client-side redaction pass (key + value shape — tool-output keys
              are vendor-controlled), see redactRunOutput.ts */}
          {JSON.stringify(redactToolPayload(block.output), null, 2)}
        </pre>
      )}
    </div>
  );
});
