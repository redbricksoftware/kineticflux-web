import { useState } from 'react';
import { Trash2, ChevronUp, ChevronDown, Plus } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { IconButton, DeleteButton, SecondaryButton, CancelButton, Input } from '@/components/ui';
import { BuiltinOpENUM } from '@kineticflux/shared-dto/components/data-mapper/builtin-op.enum';
import type { TransformStepDTO } from '@kineticflux/shared-dto/components/data-mapper/transform-step.dto';
import { applyBuiltinInBrowser } from './applyBuiltinInBrowser';
import { RegexPending, useRegexReplace } from './regexInWorker';
import { stepId } from './stepId';

interface Props {
  initialValue: unknown;
  recordSource: unknown;
  steps: TransformStepDTO[];
  onChange: (steps: TransformStepDTO[]) => void;
}

const OPS_WITH_NO_ARGS: BuiltinOpENUM[] = [
  BuiltinOpENUM.TRIM, BuiltinOpENUM.LOWERCASE, BuiltinOpENUM.UPPERCASE, BuiltinOpENUM.PARSE_NUMBER, BuiltinOpENUM.PARSE_DATE,
];

export function BuiltinTab({ initialValue, recordSource, steps, onChange }: Props) {
  const { t } = useTranslation('canvas');
  const [picker, setPicker] = useState(false);

  const builtinSteps = steps.filter(s => s.kind === 'builtin') as Array<TransformStepDTO & { kind: 'builtin' }>;

  // Compute running preview values per step
  const regexReplace = useRegexReplace();
  const previews: Array<{ ok: true; value: unknown } | { ok: false; error: string | null }> = [];
  let cursor: unknown = initialValue;
  for (const step of steps) {
    try {
      if (step.kind === 'builtin') {
        cursor = applyBuiltinInBrowser(step.op, cursor, step.args, regexReplace);
      } else {
        cursor = undefined;
      }
      previews.push({ ok: true, value: cursor });
    } catch (err) {
      previews.push({ ok: false, error: err instanceof RegexPending ? null : (err as Error).message });
      break;
    }
  }
  void recordSource;

  const updateStep = (idx: number, patch: Partial<TransformStepDTO>) => {
    onChange(steps.map((s, i) => i === idx ? { ...s, ...patch } as TransformStepDTO : s));
  };
  const removeStep = (idx: number) => onChange(steps.filter((_, i) => i !== idx));
  const moveStep = (idx: number, dir: -1 | 1) => {
    const j = idx + dir;
    if (j < 0 || j >= steps.length) return;
    const next = [...steps];
    [next[idx], next[j]] = [next[j]!, next[idx]!];
    onChange(next);
  };
  const addOp = (op: BuiltinOpENUM) => {
    const args = OPS_WITH_NO_ARGS.includes(op) ? undefined : defaultArgsFor(op);
    onChange([...steps, { kind: 'builtin', op, args }]);
    setPicker(false);
  };

  return (
    <div className="p-3">
      <div className="flex flex-col gap-1.5">
        {steps.map((step, idx) => (
          // W10: stable per-item key — never key={idx} on reorderable lists
          <div key={stepId(step, idx)} className="flex items-center gap-2 text-[11px] border border-border rounded px-2 py-1 bg-muted">
            <span className="text-muted-fg tabular-nums w-4">{idx + 1}</span>
            {step.kind === 'builtin' ? (
              <>
                <span className="font-medium text-fg">{step.op}</span>
                <ArgsEditor op={step.op} args={step.args} onChange={(args) => updateStep(idx, { args })} />
              </>
            ) : (
              <span className="font-mono text-fg">JS</span>
            )}
            <div className="ml-auto flex items-center gap-1 text-muted-fg">
              <IconButton type="button" onClick={() => moveStep(idx, -1)} aria-label={t('dataMapper.transform.builtin.moveUp')} disabled={idx === 0}><ChevronUp data-slot="icon" size={11} /></IconButton>
              <IconButton type="button" onClick={() => moveStep(idx, 1)} aria-label={t('dataMapper.transform.builtin.moveDown')} disabled={idx === steps.length - 1}><ChevronDown data-slot="icon" size={11} /></IconButton>
              <DeleteButton type="button" onClick={() => removeStep(idx)} aria-label={t('dataMapper.transform.builtin.removeStep', { index: idx + 1 })}><Trash2 data-slot="icon" size={11} /></DeleteButton>
            </div>
          </div>
        ))}
        {picker ? (
          <div className="border border-border rounded p-1.5">
            <div className="grid grid-cols-3 gap-1">
              {Object.values(BuiltinOpENUM).map(op => (
                <SecondaryButton
                  key={op}
                  type="button"
                  onClick={() => addOp(op)}
                  className="text-[10px]"
                >{op}</SecondaryButton>
              ))}
            </div>
            <div className="text-right mt-1">
              <CancelButton type="button" onClick={() => setPicker(false)}>{t('dataMapper.transform.builtin.cancel')}</CancelButton>
            </div>
          </div>
        ) : (
          <CancelButton type="button" onClick={() => setPicker(true)} className="self-start text-[11px] mt-1">
            <Plus data-slot="icon" size={11} /> {t('dataMapper.transform.builtin.addStep')}
          </CancelButton>
        )}
      </div>

      <div className="mt-3 bg-fg text-bg rounded p-2 font-mono text-[10px]">
        <div><span className="opacity-60">{t('dataMapper.transform.preview.in')}</span> {JSON.stringify(initialValue)}</div>
        {previews.map((p, i) => (
          // Preview rows are stable-ordered (same index = same step) so idx key is acceptable here
          <div key={i} className={p.ok || p.error === null ? '' : 'text-red-300'}>
            <span className="opacity-60">{t('dataMapper.transform.preview.step', { n: i + 1 })}</span> {p.ok ? JSON.stringify(p.value) : p.error === null ? '…' : t('dataMapper.transform.preview.error', { msg: p.error })}
          </div>
        ))}
      </div>

      {builtinSteps.length === 0 && (
        <div className="mt-3 text-[10px] text-muted-fg">{t('dataMapper.transform.noTransforms')}</div>
      )}
    </div>
  );
}

function defaultArgsFor(op: BuiltinOpENUM): Record<string, unknown> {
  switch (op) {
    case BuiltinOpENUM.IF_BLANK: return { replacement: '' };
    case BuiltinOpENUM.DEFAULT: return { value: '' };
    case BuiltinOpENUM.FORMAT_DATE: return { format: 'YYYY-MM-DD' };
    case BuiltinOpENUM.REGEX_REPLACE: return { pattern: '', replacement: '' };
    default: return {};
  }
}

function ArgsEditor({ op, args, onChange }: { op: BuiltinOpENUM; args: Record<string, unknown> | undefined; onChange: (a: Record<string, unknown> | undefined) => void }) {
  const { t } = useTranslation('canvas');
  switch (op) {
    case BuiltinOpENUM.IF_BLANK:
      return <ArgInput label="replacement" value={(args?.['replacement'] as string) ?? ''} onChange={v => onChange({ ...args, replacement: v })} />;
    case BuiltinOpENUM.DEFAULT:
      return <ArgInput label="value" value={String(args?.['value'] ?? '')} onChange={v => onChange({ ...args, value: v })} />;
    case BuiltinOpENUM.FORMAT_DATE:
      return <ArgInput label="format" value={(args?.['format'] as string) ?? ''} onChange={v => onChange({ ...args, format: v })} />;
    case BuiltinOpENUM.PARSE_DATE:
      // Without a format, the date is read as it is written, e.g. 2026-05-03.
      return (
        <ArgInput
          label="format"
          value={(args?.['format'] as string) ?? ''}
          placeholder={t('dataMapper.transform.builtin.optional')}
          hint={t('dataMapper.transform.builtin.parseDateFormat')}
          onChange={v => onChange(v === '' ? undefined : { ...args, format: v })}
        />
      );
    case BuiltinOpENUM.REGEX_REPLACE:
      return (
        <>
          <ArgInput label="pattern" value={(args?.['pattern'] as string) ?? ''} onChange={v => onChange({ ...args, pattern: v })} />
          <ArgInput label="replacement" value={(args?.['replacement'] as string) ?? ''} onChange={v => onChange({ ...args, replacement: v })} />
          <ArgInput label="flags" value={(args?.['flags'] as string) ?? ''} onChange={v => onChange({ ...args, flags: v })} />
        </>
      );
    default:
      return null;
  }
}

function ArgInput({ label, value, placeholder, hint, onChange }: { label: string; value: string; placeholder?: string; hint?: string; onChange: (v: string) => void }) {
  return (
    <span className="inline-flex items-center gap-1">
      <span className="text-muted-fg text-[10px]">{label}=</span>
      <Input
        value={value}
        placeholder={placeholder}
        title={hint}
        aria-label={hint}
        onChange={e => onChange(e.target.value)}
        className="text-[10px] font-mono w-24"
      />
    </span>
  );
}
