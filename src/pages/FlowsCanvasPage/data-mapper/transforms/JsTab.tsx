import { useTranslation } from 'react-i18next';
import { CancelButton, DeleteButton } from '@/components/ui';
import type { TransformStepDTO } from '@kineticflux/shared-dto/components/data-mapper/transform-step.dto';
import type { JsScope } from './jsCompletion';
import { JsCode } from './JsCode';
import { stepId } from './stepId';
import { jsSyntaxErrorOf } from '../../preRunValidation';

interface Props {
  steps: TransformStepDTO[];
  /** What the code can use. `value` is that of the first step. */
  scope: JsScope;
  onChange: (steps: TransformStepDTO[]) => void;
}

export function JsTab({ steps, scope, onChange }: Props) {
  const { t } = useTranslation('canvas');
  // Phase 1 model: 0 or 1 JS step at the end of the chain. Multiple JS steps
  // are allowed by the storage model; the editor just lists them and lets
  // users add a new one.

  // R3 finding #2: preserve each step's original position when editing.
  // Build a list of (originalIndex, step) for JS steps so we can edit/remove
  // them in-place rather than splitting+recombining (which force-moves JS to end).
  const jsStepsWithIndex = steps
    .map((s, i) => ({ step: s, idx: i }))
    .filter((x): x is { step: TransformStepDTO & { kind: 'js' }; idx: number } => x.step.kind === 'js');

  const setSource = (originalIdx: number, source: string) => {
    onChange(steps.map((s, i) => i === originalIdx ? { ...s, source } : s));
  };

  const addStep = () => onChange([...steps, { kind: 'js', source: 'return value;' }]);

  const removeStep = (originalIdx: number) => {
    onChange(steps.filter((_, i) => i !== originalIdx));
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
        <div>{t('dataMapper.transform.js.suggestions')}</div>
      </div>
      {jsStepsWithIndex.map(({ step, idx }, listIdx) => {
        const syntaxError = jsSyntaxErrorOf(step.source);
        return (
        // W10: stable per-item key using a stable id derived from position (position is
        // stable across edits; same JS step at same index in the full chain).
        <div key={stepId(step, idx)} className="border border-border rounded">
          <div className="flex items-center justify-between px-2 py-1 bg-muted text-[10px]">
            <span className="text-muted-fg">{t('dataMapper.transform.js.step', { index: listIdx + 1 })}</span>
            <DeleteButton type="button" onClick={() => removeStep(idx)}>{t('dataMapper.transform.js.remove')}</DeleteButton>
          </div>
          <JsCode
            value={step.source}
            onChange={(source) => setSource(idx, source)}
            // What a step before this one makes of the value is only known in a run.
            scope={idx === 0 ? scope : { ...scope, value: null }}
            label={t('dataMapper.transform.js.step', { index: listIdx + 1 })}
            placeholder="return value.toUpperCase();"
            testId={`js-step-${listIdx}`}
          />
          {syntaxError && (
            <p
              role="status"
              data-testid={`js-step-syntax-warning-${listIdx}`}
              className="border-t border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/60 px-2 py-1 text-[10px] text-amber-800 dark:text-amber-300"
            >
              {t('dataMapper.transform.js.syntaxWarning', { line: syntaxError.line })}
            </p>
          )}
        </div>
        );
      })}
      <CancelButton
        type="button"
        onClick={addStep}
      >{t('dataMapper.transform.js.addStep')}</CancelButton>
    </div>
  );
}
