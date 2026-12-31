import { Plus, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { IconButton, SecondaryButton, CancelButton } from '@/components/ui';
import type { TransformStepDTO } from '@kineticflux/shared-dto/components/data-mapper/transform-step.dto';
import { stepId } from './stepId';

interface Props {
  steps: TransformStepDTO[];
  onClick: () => void;
  onAddClick: () => void;
  onRemove?: () => void;
}

export function PillChain({ steps, onClick, onAddClick, onRemove }: Props) {
  const { t } = useTranslation('canvas');
  const removeButton = onRemove ? (
    <IconButton
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onRemove();
      }}
      aria-label={t('dataMapper.mapping.remove')}
      title={t('dataMapper.mapping.remove')}
      data-testid="pillchain-remove"
      className="size-5! min-h-0! rounded-full! bg-card-bg! p-0! text-muted-fg ring-1 ring-border hover:text-destructive"
    >
      <X data-slot="icon" size={10} />
    </IconButton>
  ) : null;
  if (steps.length === 0) {
    return (
      <div className="flex items-center gap-1">
        <IconButton
          type="button"
          onClick={onAddClick}
          aria-label={t('dataMapper.transform.addTransform')}
          data-testid="pillchain-empty"
          className="size-6! min-h-0! rounded-full! bg-card-bg! p-0! ring-1 ring-border"
        >
          <Plus data-slot="icon" size={11} />
        </IconButton>
        {removeButton}
      </div>
    );
  }
  return (
    <div
      className="flex items-center gap-1 bg-card-bg border border-indigo-500 rounded-full px-1 py-0.5 shadow-md text-[10px]"
      data-testid="pillchain-filled"
    >
      {steps.map((s, i) => (
        // W10: stable per-item key
        <SecondaryButton
          key={stepId(s, i)}
          type="button"
          onClick={onClick}
          className="max-w-40 truncate rounded-full! px-2! py-0! text-xs/5!"
        >
          {s.kind === 'builtin' ? labelFor(s.op, s.args) : 'JS'}
        </SecondaryButton>
      ))}
      <CancelButton
        type="button"
        onClick={onAddClick}
        aria-label={t('dataMapper.transform.addAnotherTransform')}
        className="rounded-full! px-1.5! py-0! text-xs/5!"
      >
        {t('dataMapper.transform.addGlyph')}
      </CancelButton>
      {removeButton}
    </div>
  );
}

function labelFor(op: string, args?: Record<string, unknown>): string {
  if (op === 'IF_BLANK' && args?.['replacement']) return `if blank "${args['replacement']}"`;
  if (op === 'DEFAULT' && 'value' in (args ?? {})) return `default ${JSON.stringify(args!['value'])}`;
  if (op === 'REGEX_REPLACE' && args?.['pattern']) return `regex /${args['pattern']}/`;
  if (op === 'FORMAT_DATE' && args?.['format']) return `format ${args['format']}`;
  if (op === 'PARSE_DATE' && args?.['format']) return `parse_date ${args['format']}`;
  return op.toLowerCase();
}
