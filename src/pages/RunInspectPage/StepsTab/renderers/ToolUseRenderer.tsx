import { useTranslation } from 'react-i18next';
import type { ContentBlockRendererProps } from './types';
import { redactToolPayload } from '@/lib/redactRunOutput';

export const ToolUseRenderer: React.FC<ContentBlockRendererProps> = ({ block }) => {
  const { t } = useTranslation('runs');
  if (block.type !== 'tool-use') return null;
  return (
    <div className="border-l-2 border-amber-500 pl-3 py-2">
      <div className="text-xs text-amber-500">
        {t('steps.block.toolUse.calling', { name: block.toolName })}
      </div>
      <div className="text-xs text-muted-fg mt-0.5">{t('steps.block.toolUse.args')}</div>
      <pre className="text-xs font-mono mt-1 rounded bg-muted/40 p-1.5 max-h-40 overflow-auto">
        {/* WEB-SEC-019 DiD — svc is authoritative; this is a belt-and-suspenders
            client-side redaction pass (key + value shape — tool-input keys
            are vendor/LLM-controlled), see redactRunOutput.ts */}
        {JSON.stringify(redactToolPayload(block.toolInput), null, 2)}
      </pre>
    </div>
  );
};
