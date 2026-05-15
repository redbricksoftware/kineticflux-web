import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CheckCircle2, ChevronDown, ChevronRight, Play, AlertTriangle, Loader2 } from 'lucide-react';
import { usePipelineRunContext } from './PipelineRunContext';

function isValidJson(s: string): boolean {
  if (!s.trim()) return false;
  try {
    const parsed: unknown = JSON.parse(s);
    return parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed);
  } catch {
    return false;
  }
}

/**
 * PipelinePane header: Test button, run-state indicator, and a collapsible
 * JSON-inputs accordion. JSON validation gates the button (disabled on
 * invalid input); inline error renders under the textarea.
 */
export function TestHeader() {
  const { t } = useTranslation('assist');
  const run = usePipelineRunContext();
  const [inputs, setInputs] = useState('{}');
  const [accordionOpen, setAccordionOpen] = useState(false);
  const [postError, setPostError] = useState<string | null>(null);

  const inputsValid = useMemo(() => isValidJson(inputs), [inputs]);
  const disabled = !inputsValid || run.isInFlight;

  const onTest = async () => {
    setPostError(null);
    try {
      await run.kickOff(inputs);
    } catch (e) {
      const code = e instanceof Error ? e.message : 'start-failed';
      setPostError(code === 'invalid-json' ? t('pipeline.inputs.invalidJson') : t('pipeline.test.startFailed'));
    }
  };

  return (
    <div className="border-b border-border bg-card-bg">
      <div className="flex items-center gap-2 px-3 py-2">
        <button
          type="button"
          data-testid="pipeline-test-button"
          onClick={() => void onTest()}
          disabled={disabled}
          className="inline-flex items-center gap-1 rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground disabled:opacity-50"
        >
          {run.isInFlight ? (
            <>
              <Loader2 size={12} className="animate-spin" />
              {t('pipeline.header.running')}
            </>
          ) : (
            <>
              <Play size={12} />
              {t('pipeline.header.test')}
            </>
          )}
        </button>

        <button
          type="button"
          onClick={() => setAccordionOpen((v) => !v)}
          className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-1 text-xs text-muted-fg hover:bg-muted"
          aria-expanded={accordionOpen}
        >
          {accordionOpen ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
          {t('pipeline.header.inputs')}
        </button>

        <div className="ml-auto flex items-center gap-1 text-xs">
          {!run.isInFlight && run.runStatus === 'succeeded' && (
            <span aria-label="success" className="text-green-600 dark:text-green-400">
              <CheckCircle2 size={14} />
            </span>
          )}
          {!run.isInFlight && (run.runStatus === 'failed' || run.runStatus === 'timed_out') && (
            <span aria-label="failure" className="text-red-600 dark:text-red-400">
              <AlertTriangle size={14} />
            </span>
          )}
        </div>
      </div>

      {accordionOpen && (
        <div className="border-t border-border px-3 py-2">
          <label className="text-[10px] uppercase tracking-wide text-muted-fg" htmlFor="pipeline-inputs">
            {t('pipeline.inputs.label')}
          </label>
          <textarea
            id="pipeline-inputs"
            data-testid="pipeline-inputs-textarea"
            value={inputs}
            onChange={(e) => setInputs(e.target.value)}
            spellCheck={false}
            className="mt-1 w-full rounded border border-border bg-card-bg px-2 py-1 font-mono text-xs"
            rows={4}
          />
          {!inputsValid && (
            <div role="alert" className="mt-1 text-[11px] text-red-600 dark:text-red-400">
              {t('pipeline.inputs.invalidJson')}
            </div>
          )}
        </div>
      )}

      {postError && (
        <div role="alert" className="border-t border-red-200 bg-red-50 px-3 py-1.5 text-[11px] text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
          {postError}
        </div>
      )}
    </div>
  );
}
