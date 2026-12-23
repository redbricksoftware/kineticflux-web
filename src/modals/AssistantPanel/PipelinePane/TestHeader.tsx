import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CheckCircle2, ChevronDown, ChevronRight, Play, AlertTriangle, Loader2 } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import type { Flow } from '@kineticflux/shared-dto/runs/flow.entity';
import { PermissionENUM } from '@kineticflux/shared-dto/enums/index';
import { usePipelineRunContext } from './PipelineRunContext';
import { PrimaryButton, SecondaryButton, Banner, Textarea } from '@/components/ui';
import { PublishButton } from '@/pages/FlowsCanvasPage/PublishButton';
import { useFlow, flowQueryKey } from '@/api/flows/useFlow';
import { useAuthStore } from '@/auth/authStore';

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
export function TestHeader({ orgId, flowId, canvasDirty }: { orgId: string; flowId: string; canvasDirty: boolean }) {
  const { t } = useTranslation(['assist', 'canvas']);
  const run = usePipelineRunContext();
  const qc = useQueryClient();
  const flow: Flow | undefined = useFlow(orgId, flowId).data;
  const hasPermission = useAuthStore((s) => s.hasPermission);
  const canPublish = hasPermission(orgId, PermissionENUM.FLOW_PUBLISH);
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
      setPostError(
        code === 'invalid-json' ? t('pipeline.inputs.invalidJson')
        : code === 'unreadable-field' ? t('canvas:canvas.unreadableField.run')
        : t('pipeline.test.startFailed'),
      );
    }
  };

  return (
    <div className="border-b border-border bg-card-bg">
      <div className="flex items-center gap-2 px-3 py-2">
        <PrimaryButton
          type="button"
          data-testid="pipeline-test-button"
          onClick={() => void onTest()}
          disabled={disabled}
        >
          {run.isInFlight ? (
            <>
              <Loader2 size={12} className="animate-spin" aria-hidden="true" />
              {t('pipeline.header.running')}
            </>
          ) : (
            <>
              <Play size={12} aria-hidden="true" />
              {t('pipeline.header.test')}
            </>
          )}
        </PrimaryButton>

        <SecondaryButton
          type="button"
          onClick={() => setAccordionOpen((v) => !v)}
          aria-expanded={accordionOpen}
        >
          {accordionOpen ? <ChevronDown size={12} aria-hidden="true" /> : <ChevronRight size={12} aria-hidden="true" />}
          {t('pipeline.header.inputs')}
        </SecondaryButton>

        <PublishButton
          orgId={orgId}
          flowId={flowId}
          dirty={canvasDirty}
          draftVersionId={flow?.draftVersionId ?? null}
          publishedVersionId={flow?.publishedVersionId ?? null}
          canPublish={canPublish}
          onPublished={() => void qc.invalidateQueries({ queryKey: flowQueryKey(orgId, flowId) })}
        />

        <div className="ml-auto flex items-center gap-1 text-xs">
          {!run.isInFlight && run.runStatus === 'succeeded' && (
            <span aria-label={t('pipeline.header.statusSuccess')} className="text-green-600 dark:text-green-400">
              <CheckCircle2 size={14} aria-hidden="true" />
            </span>
          )}
          {!run.isInFlight && (run.runStatus === 'failed' || run.runStatus === 'timed_out') && (
            <span aria-label={t('pipeline.header.statusFailure')} className="text-red-600 dark:text-red-400">
              <AlertTriangle size={14} aria-hidden="true" />
            </span>
          )}
        </div>
      </div>

      {accordionOpen && (
        <div className="border-t border-border px-3 py-2">
          <label className="text-[10px] uppercase tracking-wide text-muted-fg" htmlFor="pipeline-inputs">
            {t('pipeline.inputs.label')}
          </label>
          <Textarea
            id="pipeline-inputs"
            data-testid="pipeline-inputs-textarea"
            value={inputs}
            onChange={(e) => setInputs(e.target.value)}
            spellCheck={false}
            className="mt-1 font-mono text-xs"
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
        <Banner intent="danger" role="alert" className="rounded-none border-x-0 border-b-0 border-t">
          {postError}
        </Banner>
      )}
    </div>
  );
}
