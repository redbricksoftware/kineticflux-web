import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { TemplateReportReasonENUM } from '@kineticflux/shared-dto/enums/templateReport.enum';
import {
  FormDialog,
  CancelButton,
  SaveButton,
  Select,
  Textarea,
  Field,
  Label,
  Banner,
} from '@/components/ui';
import { useAlertStore } from '@/stores/alertStore';
import { httpStatusOf, messageFor } from '@/lib/httpError';
import { useReportCommunityTemplate } from '@/api/communityTemplates/useCommunityTemplateActions';

const REPORT_REASONS = Object.values(TemplateReportReasonENUM);

// ── Types ─────────────────────────────────────────────────────────────────────

export interface ReportTemplateDialogProps {
  open: boolean;
  onClose: () => void;
  /** null when no active org is resolved yet — submit is a no-op guard until then. */
  orgId: string | null;
  templateId: string;
}

// ── Form (chrome-less) ───────────────────────────────────────────────────────

// Mounted only while the dialog is open (see the wrapper below) so every
// fresh open starts from a blank reason/note rather than carrying over the
// previous submission's local state.
function ReportForm({
  orgId,
  templateId,
  onClose,
}: {
  orgId: string | null;
  templateId: string;
  onClose: () => void;
}) {
  const { t } = useTranslation('flows');
  const pushAlert = useAlertStore((s) => s.push);
  const report = useReportCommunityTemplate();

  const [reason, setReason] = useState<TemplateReportReasonENUM>(TemplateReportReasonENUM.MALICIOUS);
  const [note, setNote] = useState('');
  const [alreadyReported, setAlreadyReported] = useState(false);

  async function handleSubmit() {
    if (!orgId) return;
    setAlreadyReported(false);
    try {
      await report.mutateAsync({
        orgId,
        templateId,
        body: { reason, note: note.trim() || undefined },
      });
      pushAlert({ variant: 'success', title: t('templates.community.report.thanks') });
      onClose();
    } catch (err: unknown) {
      if (httpStatusOf(err) === 409) {
        setAlreadyReported(true);
      } else {
        pushAlert({ variant: 'error', title: messageFor(err, t) });
      }
    }
  }

  return (
    <>
      <div className="space-y-4">
        {alreadyReported && (
          <Banner intent="warning" role="alert">
            {t('templates.community.report.already')}
          </Banner>
        )}
        <Field>
          <Label htmlFor="report-reason">{t('templates.community.report.reasonLabel')}</Label>
          <Select
            id="report-reason"
            value={reason}
            onChange={(e) => setReason(e.target.value as TemplateReportReasonENUM)}
          >
            {REPORT_REASONS.map((r) => (
              <option key={r} value={r}>
                {t(`templates.community.report.reason.${r}`)}
              </option>
            ))}
          </Select>
        </Field>
        <Field>
          <Label htmlFor="report-note">{t('templates.community.report.noteLabel')}</Label>
          <Textarea
            id="report-note"
            rows={3}
            maxLength={2000}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </Field>
      </div>
      <div className="flex justify-end gap-2 pt-4">
        <CancelButton type="button" onClick={onClose} disabled={report.isPending}>
          {t('create.cancel')}
        </CancelButton>
        <SaveButton type="button" onClick={() => void handleSubmit()} disabled={report.isPending || !orgId}>
          {t('templates.community.report.submit')}
        </SaveButton>
      </div>
    </>
  );
}

// ── Modal wrapper ─────────────────────────────────────────────────────────────

export function ReportTemplateDialog({ open, onClose, orgId, templateId }: ReportTemplateDialogProps) {
  const { t } = useTranslation('flows');
  return (
    <FormDialog
      open={open}
      onClose={onClose}
      title={t('templates.community.report.title')}
      footer={null}
    >
      {open ? <ReportForm key="open" orgId={orgId} templateId={templateId} onClose={onClose} /> : null}
    </FormDialog>
  );
}
