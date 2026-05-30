import { useState } from 'react';
import type { AxiosError } from 'axios';
import { useTranslation } from 'react-i18next';
import { useUpdateFlowInfo } from '@/api/flows/useUpdateFlowInfo';
import IconPickerField from '@/components/common/IconPickerField';
import GradientPickerField from '@/components/common/GradientPickerField';

const NAME_MAX = 120;
const DESCRIPTION_MAX = 2000;

export interface FlowInfoFormProps {
  organizationId: string;
  flowId: string;
  initialName: string;
  initialDescription: string | null;
  initialIcon?: string | null;
  initialGradient?: string | null;
  /** Optional: rendered as a Cancel button beside Save. If absent, only Save renders. */
  onCancel?: () => void;
  onSaved?: (saved: { name: string; description: string | null; icon: string; gradient: string }) => void;
}

export function FlowInfoForm({
  organizationId,
  flowId,
  initialName,
  initialDescription,
  initialIcon,
  initialGradient,
  onCancel,
  onSaved,
}: FlowInfoFormProps) {
  const { t } = useTranslation('flows');
  const [name, setName] = useState(initialName);
  const [description, setDescription] = useState(initialDescription ?? '');
  const [icon, setIcon] = useState(initialIcon ?? 'Workflow');
  const [gradient, setGradient] = useState(initialGradient ?? '0');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const update = useUpdateFlowInfo(organizationId, flowId);

  const trimmedName = name.trim();
  const canSave = trimmedName.length > 0 && trimmedName.length <= NAME_MAX && !update.isPending;

  async function handleSave() {
    setErrorMsg(null);
    const body = {
      name: trimmedName,
      description: description.length === 0 ? null : description,
      icon,
      gradient,
    };
    try {
      await update.mutateAsync(body);
      onSaved?.(body);
    } catch (err) {
      const ax = err as AxiosError<{ message?: string }>;
      setErrorMsg(ax.response?.data?.message ?? ax.message ?? t('info.modal.savingError'));
    }
  }

  return (
    <div>
      <label className="mb-3 block text-sm">
        <span className="mb-1 block font-medium">{t('info.modal.nameLabel')}</span>
        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={NAME_MAX}
          className="w-full rounded-md border border-border bg-background px-3 py-1.5 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        />
      </label>

      <label className="mb-3 block text-sm">
        <span className="mb-1 block font-medium">{t('info.modal.descriptionLabel')}</span>
        <textarea
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          maxLength={DESCRIPTION_MAX}
          rows={4}
          className="w-full resize-y rounded-md border border-border bg-background px-3 py-1.5 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        />
      </label>

      <div className="mb-3 space-y-1.5">
        <span className="mb-1 block text-sm font-medium">{t('info.modal.iconLabel')}</span>
        <IconPickerField value={icon} onChange={setIcon} />
      </div>

      <div className="mb-3 space-y-1.5">
        <span className="mb-1 block text-sm font-medium">{t('info.modal.colorLabel')}</span>
        <GradientPickerField value={gradient} onChange={setGradient} />
      </div>

      {errorMsg && (
        <p role="alert" className="mb-3 rounded bg-red-50 px-2 py-1 text-sm text-red-900">
          {errorMsg}
        </p>
      )}

      <div className="mt-4 flex justify-end gap-2">
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="rounded-md border border-border bg-background px-3 py-1.5 text-sm hover:bg-accent"
          >
            {t('create.cancel')}
          </button>
        )}
        <button
          type="button"
          onClick={handleSave}
          disabled={!canSave}
          className="rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground disabled:opacity-50"
        >
          {update.isPending ? t('canvas.saving') : t('canvas.save')}
        </button>
      </div>
    </div>
  );
}

// Modal wrapper — preserved for FlowsListPage/FlowRow.tsx
interface ModalProps extends FlowInfoFormProps {
  open: boolean;
  onClose: () => void;
}

export function FlowInfoModal({ open, onClose, ...formProps }: ModalProps) {
  const { t } = useTranslation('flows');
  const [resetKey, setResetKey] = useState(0);
  const [wasOpen, setWasOpen] = useState(open);

  // Bump the reset key when the modal transitions open (adjust during render
  // rather than in an effect) so the form remounts with fresh values.
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setResetKey((k) => k + 1);
  }

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40"
      role="dialog"
      aria-modal="true"
      aria-labelledby="flow-info-modal-title"
    >
      <div className="w-full max-w-md rounded-lg bg-background p-5 shadow-lg">
        <h2 id="flow-info-modal-title" className="mb-4 text-lg font-semibold">
          {t('info.modal.title')}
        </h2>
        <FlowInfoForm
          key={resetKey}
          {...formProps}
          onCancel={onClose}
          onSaved={(saved) => {
            formProps.onSaved?.(saved);
            onClose();
          }}
        />
      </div>
    </div>
  );
}
