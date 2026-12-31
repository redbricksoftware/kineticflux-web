import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Dialog,
  DialogTitle,
  DialogDescription,
  DialogBody,
  DialogActions,
  Field,
  Label,
  Textarea,
  PrimaryButton,
  CancelButton,
} from '@/components/ui';

const STORAGE_PREFIX = 'kf_test_run_input:';

export function readLastTestRunInput(flowId: string): string | null {
  try {
    return localStorage.getItem(`${STORAGE_PREFIX}${flowId}`);
  } catch {
    return null;
  }
}

export function writeLastTestRunInput(flowId: string, rawJson: string): void {
  try {
    localStorage.setItem(`${STORAGE_PREFIX}${flowId}`, rawJson);
  } catch {
    // Ignore storage quota or private-mode errors.
  }
}

/** Finds the first Data Mapper sample payload in the canvas nodes, if any. */
export function findMapperSampleJson(
  nodes: ReadonlyArray<{ data?: Record<string, unknown> }>,
): string | null {
  for (const node of nodes) {
    const data = node.data;
    if (!data) continue;
    const componentId = data.componentId;
    if (componentId !== 'core.data-mapper') continue;
    const config = (data.config ?? (data.inputs as Record<string, unknown> | undefined)?.config) as
      | { source?: { kind?: string; data?: unknown } }
      | undefined;
    if (
      config?.source?.kind === 'sample' &&
      config.source.data !== undefined &&
      config.source.data !== null
    ) {
      return JSON.stringify(config.source.data, null, 2);
    }
  }
  return null;
}

interface ParsedInput {
  value: Record<string, unknown> | null;
  errorKey: 'invalidJson' | 'mustBeObject' | null;
}

function parseTestJson(raw: string): ParsedInput {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { value: null, errorKey: 'mustBeObject' };
    }
    return { value: parsed as Record<string, unknown>, errorKey: null };
  } catch {
    return { value: null, errorKey: 'invalidJson' };
  }
}

interface RunTestDataDialogProps {
  open: boolean;
  flowId: string;
  initialJson: string;
  onSubmit: (inputs: Record<string, unknown>) => void;
  onClose: () => void;
}

export function RunTestDataDialog({
  open,
  flowId,
  initialJson,
  onSubmit,
  onClose,
}: RunTestDataDialogProps) {
  const { t } = useTranslation(['canvas', 'common']);
  const [raw, setRaw] = useState(initialJson);
  const parsed = parseTestJson(raw);

  function handleRun() {
    if (!parsed.value) return;
    writeLastTestRunInput(flowId, raw);
    onSubmit(parsed.value);
  }

  return (
    <Dialog open={open} onClose={onClose} size="lg">
      <DialogTitle>{t('canvas:canvas.testRun.dialog.title')}</DialogTitle>
      <DialogDescription>{t('canvas:canvas.testRun.dialog.description')}</DialogDescription>
      <DialogBody>
        <Field>
          <Label htmlFor="test-run-json-input">{t('canvas:canvas.testRun.dialog.label')}</Label>
          <Textarea
            id="test-run-json-input"
            rows={8}
            value={raw}
            onChange={(e) => setRaw(e.target.value)}
            onKeyDown={(e) => {
              // Pressing Enter inside the JSON box must add a newline, not submit the dialog.
              if (e.key === 'Enter') e.stopPropagation();
            }}
            spellCheck={false}
            autoComplete="off"
            invalid={parsed.errorKey !== null}
            className="mt-1 [&_textarea]:font-mono [&_textarea]:text-xs"
          />
        </Field>
        {parsed.errorKey && (
          <p role="alert" className="mt-2 text-xs text-red-600 dark:text-red-400">
            {t(`canvas:canvas.testRun.dialog.${parsed.errorKey}`)}
          </p>
        )}
      </DialogBody>
      <DialogActions>
        <CancelButton type="button" onClick={onClose}>
          {t('common:actions.cancel')}
        </CancelButton>
        <PrimaryButton
          type="button"
          disabled={parsed.value === null}
          onClick={handleRun}
        >
          {t('canvas:canvas.testRun.dialog.run')}
        </PrimaryButton>
      </DialogActions>
    </Dialog>
  );
}
