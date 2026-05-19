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
      <div className="bg-amber-50 dark:bg-amber-950 border border-amber-200 dark:border-amber-900 rounded p-2 text-[10px] text-amber-900 dark:text-amber-200">
        <strong>{t('dataMapper.transform.js.warning')}</strong>
      </div>
      <div className="text-[10px] text-muted-fg space-y-1">
        <div>{t('dataMapper.transform.js.bindingsLabel')}</div>
        <div className="font-mono"><span className="text-blue-600 dark:text-blue-400">{t('dataMapper.transform.js.value')}</span> {t('dataMapper.transform.js.valueDesc')}</div>
        <div className="font-mono"><span className="text-blue-600 dark:text-blue-400">{t('dataMapper.transform.js.source')}</span> {t('dataMapper.transform.js.sourceDesc')}</div>
      </div>
      {jsSteps.map((step, idx) => (
        <div key={idx} className="border border-border rounded">
          <div className="flex items-center justify-between px-2 py-1 bg-muted text-[10px]">
            <span className="text-muted-fg">{t('dataMapper.transform.js.step', { index: idx + 1 })}</span>
            <button onClick={() => removeStep(idx)} className="text-muted-fg hover:text-red-500 dark:hover:text-red-400 text-[10px]">{t('dataMapper.transform.js.remove')}</button>
          </div>
          <textarea
            value={step.source}
            onChange={e => setSource(idx, e.target.value)}
            className="w-full h-32 font-mono text-[11px] p-2 bg-card-bg text-fg outline-none"
            placeholder="return value.toUpperCase();"
            spellCheck={false}
            data-testid={`js-step-${idx}`}
          />
        </div>
      ))}
      <button
        onClick={addStep}
        className="text-[11px] text-indigo-600 hover:text-indigo-800"
      >{t('dataMapper.transform.js.addStep')}</button>
    </div>
  );
}
