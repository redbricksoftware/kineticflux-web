import { useTranslation } from 'react-i18next';
import type { PathStep } from '@kineticflux/shared-dto/template-expressions/grammar';
import { buildExpression } from './buildExpression';

interface Props {
  selectedNodeId: string | null;
  selectedPath: PathStep[];
  defaultValue: string;
  /** When set, shown verbatim instead of the buildExpression() result (e.g. the "now" token). */
  overrideExpression?: string;
}

export function ExpressionPreview({ selectedNodeId, selectedPath, defaultValue, overrideExpression }: Props) {
  const { t } = useTranslation('template-picker');
  const expr = overrideExpression ?? buildExpression(selectedNodeId, selectedPath, defaultValue);

  return (
    <div className="flex flex-col gap-1">
      <span className="text-[10px] font-medium text-muted-fg">{t('preview_label')}</span>
      <code className="block rounded border border-input bg-muted px-2 py-1.5 text-[11px] font-mono text-fg min-h-[28px] break-all">
        {expr || <span className="text-muted-fg italic">—</span>}
      </code>
    </div>
  );
}
