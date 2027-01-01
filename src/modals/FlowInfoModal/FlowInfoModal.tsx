import { useState } from 'react';
import type { AxiosError } from 'axios';
import { useTranslation } from 'react-i18next';
import { useUpdateFlowInfo } from '@/api/flows/useUpdateFlowInfo';
import { useAlertStore } from '@/stores/alertStore';
import IconPickerField from '@/components/common/IconPickerField';
import GradientPickerField from '@/components/common/GradientPickerField';
import {
  FormDialog,
  SaveButton,
  CancelButton,
  Banner,
  Input,
  Textarea,
  Field,
  Label,
} from '@/components/ui';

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
  const pushAlert = useAlertStore((s) => s.push);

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
      pushAlert({ variant: 'success', title: t('info.modal.toastSaved') });
      onSaved?.(body);
    } catch (err) {
      const ax = err as AxiosError<{ message?: string }>;
      setErrorMsg(ax.response?.data?.message ?? ax.message ?? t('info.modal.savingError'));
    }
  }

  return (
    <div>
      <Field className="mb-3">
        <Label>{t('info.modal.nameLabel')}</Label>
        <Input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={NAME_MAX}
        />
      </Field>

      <Field className="mb-3">
        <Label>{t('info.modal.descriptionLabel')}</Label>
        <Textarea
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          maxLength={DESCRIPTION_MAX}
          rows={4}
        />
      </Field>

      <div className="mb-3 space-y-1.5">
        <span className="mb-1 block text-sm font-medium">{t('info.modal.iconLabel')}</span>
        <IconPickerField value={icon} onChange={setIcon} />
      </div>

      <div className="mb-3 space-y-1.5">
        <span className="mb-1 block text-sm font-medium">{t('info.modal.colorLabel')}</span>
        <GradientPickerField value={gradient} onChange={setGradient} />
      </div>

      {errorMsg && (
        <Banner intent="danger" role="alert" className="mb-3">
          {errorMsg}
        </Banner>
      )}

      <div className="mt-4 flex justify-end gap-2">
        {onCancel && (
          <CancelButton type="button" onClick={onCancel}>
            {t('create.cancel')}
          </CancelButton>
        )}
        <SaveButton
          type="button"
          onClick={() => void handleSave()}
          disabled={!canSave}
        >
          {update.isPending ? t('canvas.saving') : t('canvas.save')}
        </SaveButton>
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

  return (
    <FormDialog
      open={open}
      onClose={onClose}
      title={t('info.modal.title')}
      footer={null}
      size="md"
    >
      {open ? (
        <FlowInfoForm
          key={resetKey}
          {...formProps}
          onCancel={onClose}
          onSaved={(saved) => {
            formProps.onSaved?.(saved);
            onClose();
          }}
        />
      ) : null}
    </FormDialog>
  );
}
