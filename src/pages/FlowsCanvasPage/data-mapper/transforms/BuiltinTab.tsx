import { useState } from 'react';
import { Trash2, ChevronUp, ChevronDown, Plus } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { BuiltinOpENUM } from '@kineticflux/shared-dto/dist/components/data-mapper/builtin-op.enum';
import type { TransformStepDTO } from '@kineticflux/shared-dto/dist/components/data-mapper/transform-step.dto';
import { applyBuiltinInBrowser } from './applyBuiltinInBrowser';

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
  const previews: Array<{ ok: true; value: unknown } | { ok: false; error: string }> = [];
  let cursor: unknown = initialValue;
  for (const step of steps) {
    try {
      if (step.kind === 'builtin') {
        cursor = applyBuiltinInBrowser(step.op, cursor, step.args);
      } else {
        cursor = undefined;
      }
      previews.push({ ok: true, value: cursor });
    } catch (err) {
      previews.push({ ok: false, error: (err as Error).message });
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
          <div key={idx} className="flex items-center gap-2 text-[11px] border border-zinc-200 rounded px-2 py-1 bg-zinc-50">
            <span className="text-zinc-400 tabular-nums w-4">{idx + 1}</span>
            {step.kind === 'builtin' ? (
              <>
                <span className="font-medium text-zinc-900">{step.op}</span>
                <ArgsEditor op={step.op} args={step.args} onChange={(args) => updateStep(idx, { args })} />
              </>
            ) : (
              <span className="font-mono text-zinc-700">JS</span>
            )}
            <div className="ml-auto flex items-center gap-1 text-zinc-400">
              <button onClick={() => moveStep(idx, -1)} aria-label={t('dataMapper.transform.builtin.moveUp')} disabled={idx === 0}><ChevronUp size={11} /></button>
              <button onClick={() => moveStep(idx, 1)} aria-label={t('dataMapper.transform.builtin.moveDown')} disabled={idx === steps.length - 1}><ChevronDown size={11} /></button>
              <button onClick={() => removeStep(idx)} aria-label={t('dataMapper.transform.builtin.removeStep', { index: idx + 1 })}><Trash2 size={11} /></button>
            </div>
          </div>
        ))}
        {picker ? (
          <div className="border border-zinc-300 rounded p-1.5">
            <div className="grid grid-cols-3 gap-1">
              {Object.values(BuiltinOpENUM).map(op => (
                <button
                  key={op}
                  onClick={() => addOp(op)}
                  className="text-[10px] px-2 py-1 bg-white border border-zinc-200 rounded hover:bg-zinc-50"
                >{op}</button>
              ))}
            </div>
            <div className="text-right mt-1">
              <button onClick={() => setPicker(false)} className="text-[10px] text-zinc-500">{t('dataMapper.transform.builtin.cancel')}</button>
            </div>
          </div>
        ) : (
          <button onClick={() => setPicker(true)} className="self-start text-[11px] text-indigo-600 hover:text-indigo-800 flex items-center gap-1 mt-1">
            <Plus size={11} /> {t('dataMapper.transform.builtin.addStep')}
          </button>
        )}
      </div>

      <div className="mt-3 bg-zinc-900 text-zinc-200 rounded p-2 font-mono text-[10px]">
        <div><span className="text-zinc-500">{t('dataMapper.transform.preview.in')}</span> {JSON.stringify(initialValue)}</div>
        {previews.map((p, i) => (
          <div key={i} className={p.ok ? '' : 'text-red-300'}>
            <span className="text-zinc-500">{t('dataMapper.transform.preview.step', { n: i + 1 })}</span> {p.ok ? JSON.stringify(p.value) : t('dataMapper.transform.preview.error', { msg: p.error })}
          </div>
        ))}
      </div>

      {builtinSteps.length === 0 && (
        <div className="mt-3 text-[10px] text-zinc-500">{t('dataMapper.transform.noTransforms')}</div>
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

function ArgsEditor({ op, args, onChange }: { op: BuiltinOpENUM; args: Record<string, unknown> | undefined; onChange: (a: Record<string, unknown>) => void }) {
  switch (op) {
    case BuiltinOpENUM.IF_BLANK:
      return <ArgInput label="replacement" value={(args?.['replacement'] as string) ?? ''} onChange={v => onChange({ ...args, replacement: v })} />;
    case BuiltinOpENUM.DEFAULT:
      return <ArgInput label="value" value={String(args?.['value'] ?? '')} onChange={v => onChange({ ...args, value: v })} />;
    case BuiltinOpENUM.FORMAT_DATE:
      return <ArgInput label="format" value={(args?.['format'] as string) ?? ''} onChange={v => onChange({ ...args, format: v })} />;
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

function ArgInput({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <span className="inline-flex items-center gap-1">
      <span className="text-zinc-400 text-[10px]">{label}=</span>
      <input
        value={value}
        onChange={e => onChange(e.target.value)}
        className="text-[10px] font-mono px-1 py-0.5 border border-zinc-300 rounded w-24"
      />
    </span>
  );
}
