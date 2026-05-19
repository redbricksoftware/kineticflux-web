import { Plus } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { TransformStepDTO } from '@kineticflux/shared-dto/dist/components/data-mapper/transform-step.dto';

interface Props {
  steps: TransformStepDTO[];
  onClick: () => void;
  onAddClick: () => void;
}

export function PillChain({ steps, onClick, onAddClick }: Props) {
  const { t } = useTranslation('canvas');
  if (steps.length === 0) {
    return (
      <button
        type="button"
        onClick={onAddClick}
        className="w-5 h-5 rounded-full bg-card-bg border border-input grid place-items-center text-muted-fg hover:border-indigo-500 hover:text-indigo-600 shadow-sm"
        aria-label={t('dataMapper.transform.addTransform')}
        data-testid="pillchain-empty"
      >
        <Plus size={11} />
      </button>
    );
  }
  return (
    <div
      className="flex items-center gap-1 bg-card-bg border border-indigo-500 rounded-full px-1 py-0.5 shadow-md text-[10px]"
      data-testid="pillchain-filled"
    >
      {steps.map((s, i) => (
        <button
          key={i}
          type="button"
          onClick={onClick}
          className="bg-indigo-100 text-indigo-900 px-2 py-0.5 rounded-full hover:bg-indigo-200"
        >
          {s.kind === 'builtin' ? labelFor(s.op, s.args) : 'JS'}
        </button>
      ))}
      <button
        type="button"
        onClick={onAddClick}
        className="text-indigo-600 hover:text-indigo-800 px-1"
        aria-label={t('dataMapper.transform.addAnotherTransform')}
      >
        {t('dataMapper.transform.addGlyph')}
      </button>
    </div>
  );
}

function labelFor(op: string, args?: Record<string, unknown>): string {
  if (op === 'IF_BLANK' && args?.['replacement']) return `if blank "${args['replacement']}"`;
  if (op === 'DEFAULT' && 'value' in (args ?? {})) return `default ${JSON.stringify(args!['value'])}`;
  if (op === 'REGEX_REPLACE' && args?.['pattern']) return `regex /${args['pattern']}/`;
  if (op === 'FORMAT_DATE' && args?.['format']) return `format ${args['format']}`;
  return op.toLowerCase();
}
