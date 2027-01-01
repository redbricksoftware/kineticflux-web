import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import {
  Dialog,
  DialogTitle,
  DialogDescription,
  DialogBody,
  DialogActions,
  Field,
  Label,
  Select,
  Textarea,
  PrimaryButton,
  CancelButton,
  IconButton,
} from '@/components/ui';
import {
  buildTriggerRunInputs,
  writeLastTestRunInput,
  type FlowTriggerOption,
} from './runTestInput';

interface ParsedInput {
  valid: boolean;
  value: unknown;
  errorKey: 'invalidJson' | 'mustBeObject' | null;
}

function parseTestJson(raw: string, requireObject: boolean): ParsedInput {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (requireObject && (!parsed || typeof parsed !== 'object' || Array.isArray(parsed))) {
      return { valid: false, value: null, errorKey: 'mustBeObject' };
    }
    return { valid: true, value: parsed, errorKey: null };
  } catch {
    return { valid: false, value: null, errorKey: 'invalidJson' };
  }
}

interface RunTestDataDialogProps {
  open: boolean;
  flowId: string;
  triggers: ReadonlyArray<FlowTriggerOption>;
  seedForTrigger: (trigger: FlowTriggerOption) => string;
  asyncSeedForTrigger?: (trigger: FlowTriggerOption) => Promise<string | null>;
  title?: string;
  description?: string;
  submitLabel?: string;
  onSendEmpty?: () => void;
  onSubmit: (inputs: Record<string, unknown>) => void;
  onClose: () => void;
}

export function RunTestDataDialog({
  open,
  flowId,
  triggers,
  seedForTrigger,
  asyncSeedForTrigger,
  title,
  description,
  submitLabel,
  onSendEmpty,
  onSubmit,
  onClose,
}: RunTestDataDialogProps) {
  const { t } = useTranslation(['canvas', 'common']);
  const [selectedId, setSelectedId] = useState(triggers[0]?.id ?? '');
  const selectedTrigger = triggers.find((tr) => tr.id === selectedId) ?? triggers[0]!;
  const [raw, setRaw] = useState(() => seedForTrigger(selectedTrigger));
  const editedRef = useRef(false);

  const isWebhook = selectedTrigger.kind === 'webhook';
  const parsed = parseTestJson(raw, !isWebhook);

  useEffect(() => {
    if (!open || !asyncSeedForTrigger) return;
    let cancelled = false;
    void asyncSeedForTrigger(selectedTrigger).then((loaded) => {
      if (!cancelled && !editedRef.current && loaded !== null) {
        setRaw(loaded);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [open, selectedTrigger, asyncSeedForTrigger]);

  function handleTriggerChange(nextId: string) {
    const nextTrigger = triggers.find((tr) => tr.id === nextId);
    if (!nextTrigger) return;
    editedRef.current = false;
    setSelectedId(nextTrigger.id);
    setRaw(seedForTrigger(nextTrigger));
  }

  function handleRun() {
    if (!parsed.valid) return;
    writeLastTestRunInput(flowId, selectedTrigger.id, raw);
    onSubmit(buildTriggerRunInputs(selectedTrigger, parsed.value));
  }

  return (
    <Dialog open={open} onClose={onClose} size="lg">
      <div className="flex items-start justify-between gap-2">
        <DialogTitle className="min-w-0 flex-1">
          {title ?? t('canvas:canvas.testRun.dialog.title')}
        </DialogTitle>
        <IconButton
          type="button"
          onClick={onClose}
          aria-label={t('common:actions.close')}
          title={t('common:actions.close')}
        >
          <X data-slot="icon" size={16} aria-hidden="true" />
        </IconButton>
      </div>
      <DialogDescription>
        {description ??
          (isWebhook
            ? t('canvas:canvas.testRun.dialog.webhookDescription')
            : t('canvas:canvas.testRun.dialog.description'))}
      </DialogDescription>
      <DialogBody className="space-y-4">
        {triggers.length > 1 && (
          <Field>
            <Label htmlFor="test-run-trigger-select">
              {t('canvas:canvas.testRun.dialog.triggerSelectLabel')}
            </Label>
            <Select
              id="test-run-trigger-select"
              value={selectedTrigger.id}
              onChange={(e) => handleTriggerChange(e.target.value)}
            >
              {triggers.map((tr) => (
                <option key={tr.id} value={tr.id}>
                  {tr.label}
                </option>
              ))}
            </Select>
          </Field>
        )}
        <Field>
          <Label htmlFor="test-run-json-input">
            {isWebhook
              ? t('canvas:canvas.testRun.dialog.webhookLabel')
              : t('canvas:canvas.testRun.dialog.triggerLabel')}
          </Label>
          <Textarea
            id="test-run-json-input"
            rows={8}
            value={raw}
            onChange={(e) => {
              editedRef.current = true;
              setRaw(e.target.value);
            }}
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
          <p role="alert" className="text-xs text-red-600 dark:text-red-400">
            {t(`canvas:canvas.testRun.dialog.${parsed.errorKey}`)}
          </p>
        )}
      </DialogBody>
      <DialogActions>
        <CancelButton type="button" onClick={onClose}>
          {t('common:actions.cancel')}
        </CancelButton>
        {onSendEmpty && (
          <CancelButton
            type="button"
            data-testid="webhook-send-empty-button"
            onClick={onSendEmpty}
          >
            {t('canvas:canvas.run.webhookDialog.sendEmpty')}
          </CancelButton>
        )}
        <PrimaryButton
          type="button"
          disabled={!parsed.valid}
          onClick={handleRun}
        >
          {submitLabel ?? t('canvas:canvas.testRun.dialog.run')}
        </PrimaryButton>
      </DialogActions>
    </Dialog>
  );
}
