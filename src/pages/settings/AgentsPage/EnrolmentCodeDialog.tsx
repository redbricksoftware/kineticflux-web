import { useTranslation } from 'react-i18next';
import type { AgentEnrolmentCode } from '@/api/agents/agentSecrets';
import { Banner, FormDialog, PrimaryButton } from '@/components/ui';
import { dateTimeOrNull } from '@/lib/format/dateTime';
import { CopyBlock } from './OttRevealModal';

/** The code with which an agent enrols its key (D16). It is shown once. */
export function EnrolmentCodeDialog({ data, onClose }: { data: AgentEnrolmentCode; onClose: () => void }) {
  const { t } = useTranslation('settings');
  return (
    <FormDialog
      open
      onClose={() => {}}
      size="xl"
      title={t('agents.enrol.title')}
      footer={<PrimaryButton onClick={onClose}>{t('agents.enrol.done')}</PrimaryButton>}
    >
      <div className="space-y-4">
        <Banner intent="warning">{t('agents.enrol.warning')}</Banner>
        <CopyBlock label={t('agents.enrol.command')} text={data.cliCommand} />
        <CopyBlock label={t('agents.enrol.code')} text={data.enrolmentCode} />
        <p className="text-sm text-muted-fg">{t('agents.enrol.expiry', { when: dateTimeOrNull(data.enrolmentCodeExpiresAt) ?? '—' })}</p>
        <p className="text-sm">{t('agents.enrol.compare')}</p>
      </div>
    </FormDialog>
  );
}
