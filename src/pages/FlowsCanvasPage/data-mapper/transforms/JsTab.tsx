import { useTranslation } from 'react-i18next';
import type { TransformStepDTO } from '@kineticflux/shared-dto/dist/components/data-mapper/transform-step.dto';

interface Props {
  steps: TransformStepDTO[];
  onChange: (steps: TransformStepDTO[]) => void;
}

export function JsTab({ steps, onChange }: Props) {
  const { t } = useTranslation('canvas');
  // Phase 1 model: 0 or 1 JS step at the end of the chain. Multiple JS steps
  // are allowed by the storage model; the editor just lists them and lets
  // users add a new one.
  const jsSteps = steps.filter(s => s.kind === 'js') as Array<TransformStepDTO & { kind: 'js' }>;
  const otherSteps = steps.filter(s => s.kind !== 'js');

  const setSource = (idx: number, source: string) => {
    const newJs = jsSteps.map((s, i) => i === idx ? { ...s, source } : s);
    onChange([...otherSteps, ...newJs]);
  };
  const addStep = () => onChange([...steps, { kind: 'js', source: 'return value;' }]);
  const removeStep = (idx: number) => {
    const newJs = jsSteps.filter((_, i) => i !== idx);
    onChange([...otherSteps, ...newJs]);
  };

  return (
    <div className="p-3 space-y-3">
      <div className="bg-amber-50 border border-amber-200 rounded p-2 text-[10px] text-amber-900">
        <strong>Live preview unavailable in editor.</strong> JS transforms run server-side at execution time. Save the mapper and run the flow to verify behavior.
      </div>
      <div className="text-[10px] text-zinc-500 space-y-1">
        <div>Bindings:</div>
        <div className="font-mono"><span className="text-blue-600">value</span> — current field value (output of previous step)</div>
        <div className="font-mono"><span className="text-blue-600">$source</span> — entire current source record</div>
      </div>
      {jsSteps.map((step, idx) => (
        <div key={idx} className="border border-zinc-200 rounded">
          <div className="flex items-center justify-between px-2 py-1 bg-zinc-50 text-[10px]">
            <span className="text-zinc-500">JS step {idx + 1}</span>
            <button onClick={() => removeStep(idx)} className="text-zinc-400 hover:text-red-500 text-[10px]">Remove</button>
          </div>
          <textarea
            value={step.source}
            onChange={e => setSource(idx, e.target.value)}
            className="w-full h-32 font-mono text-[11px] p-2 outline-none"
            placeholder="return value.toUpperCase();"
            spellCheck={false}
            data-testid={`js-step-${idx}`}
          />
        </div>
      ))}
      <button
        onClick={addStep}
        className="text-[11px] text-indigo-600 hover:text-indigo-800"
      >＋ Add JS step</button>
    </div>
  );
}
