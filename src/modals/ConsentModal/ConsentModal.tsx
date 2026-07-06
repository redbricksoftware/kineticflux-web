import ReactMarkdown from 'react-markdown';
import { useTranslation } from 'react-i18next';
import type { JSX } from 'react/jsx-runtime';
import type { PendingConsentNoticeDTO } from '@kineticflux/shared-dto/consent/consentNotice.dto';
import { Dialog, DialogTitle, DialogBody, DialogActions } from '@/components/ui';
import { PrimaryButton, CancelButton } from '@/components/ui/buttons';
import { useAcknowledgeConsent } from '@/api/consent/useAcknowledgeConsent';

export interface ConsentModalProps {
  notice: PendingConsentNoticeDTO;
  orgId: string;
  open: boolean;
  onAcknowledged: () => void;
  /** Absent = blocking (APP_WIDE); present = feature-gate "go back". */
  onCancel?: () => void;
}

export function ConsentModal({ notice, orgId, open, onAcknowledged, onCancel }: ConsentModalProps): JSX.Element {
  const { t } = useTranslation('consent');
  const ack = useAcknowledgeConsent(orgId);

  function handleAcknowledge() {
    ack.mutate({ noticeId: notice.noticeId, noticeVersion: notice.version }, { onSuccess: onAcknowledged });
  }

  return (
    // The blocking (APP_WIDE) variant has no onCancel — it must not be
    // dismissable via ESC/backdrop click, so onClose is a no-op in that case.
    <Dialog open={open} onClose={onCancel ?? (() => {})}>
      <DialogTitle>{notice.title}</DialogTitle>
      <DialogBody>
        <p className="text-sm text-zinc-500 dark:text-zinc-400">{t('modal.versionLabel', { version: notice.version })}</p>
        <div className="mt-2 space-y-2 text-sm text-zinc-700 dark:text-zinc-300 [&_strong]:font-semibold [&_a]:underline">
          {/*
            Security: raw-HTML rendering plugins (rehype-raw) and
            dangerouslySetInnerHTML are FORBIDDEN here. The notice body is
            admin-authored, but we still render it sanitized — react-markdown
            escapes embedded HTML as literal text by default — as defense in
            depth against a compromised or careless admin account.
          */}
          <ReactMarkdown>{notice.body}</ReactMarkdown>
        </div>
        {!notice.canSign && (
          <p className="mt-4 text-sm text-amber-600 dark:text-amber-400">
            {t('modal.requiresRole', { role: notice.minAckRole })}
          </p>
        )}
      </DialogBody>
      <DialogActions>
        {onCancel && <CancelButton onClick={onCancel}>{t('modal.cancel')}</CancelButton>}
        <PrimaryButton disabled={!notice.canSign || ack.isPending} onClick={handleAcknowledge}>
          {t('modal.acknowledge')}
        </PrimaryButton>
      </DialogActions>
    </Dialog>
  );
}
