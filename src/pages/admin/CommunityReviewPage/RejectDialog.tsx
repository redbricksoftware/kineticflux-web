import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FormDialog, SaveButton, CancelButton, Textarea, Field, Label } from '@/components/ui';

interface RejectDialogProps {
  open: boolean;
  onClose: () => void;
  onSubmit: (reason: string) => void;
  isSubmitting?: boolean;
}

/**
 * Inner form — mounted only while the dialog is open so a fresh open always
 * starts from a blank reason (mirrors EditTemplateDialog/ReportTemplateDialog).
 */
function RejectForm({
  onClose,
  onSubmit,
  isSubmitting,
}: {
  onClose: () => void;
  onSubmit: (reason: string) => void;
  isSubmitting?: boolean;
}) {
  const { t } = useTranslation('admin');
  const [reason, setReason] = useState('');
  const trimmed = reason.trim();

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!trimmed) return;
    onSubmit(trimmed);
  };

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      <Field>
        <Label htmlFor="reject-reason">{t('communityReview.rejectReasonLabel')}</Label>
        <Textarea
          id="reject-reason"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          rows={4}
          required
        />
      </Field>
      <div className="flex justify-end gap-2">
        <CancelButton type="button" onClick={onClose} disabled={isSubmitting}>
          {t('common:actions.cancel')}
        </CancelButton>
        <SaveButton type="submit" disabled={isSubmitting || trimmed === ''}>
          {t('communityReview.reject')}
        </SaveButton>
      </div>
    </form>
  );
}

export function RejectDialog({ open, onClose, onSubmit, isSubmitting }: RejectDialogProps) {
  const { t } = useTranslation('admin');
  return (
    <FormDialog open={open} onClose={onClose} title={t('communityReview.rejectTitle')} footer={null}>
      {open && <RejectForm key="open" onClose={onClose} onSubmit={onSubmit} isSubmitting={isSubmitting} />}
    </FormDialog>
  );
}
