import { useState } from 'react';
import { useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { AssistModeENUM } from '@kineticflux/shared-dto/enums/assistMode.enum';
import { PermissionENUM } from '@kineticflux/shared-dto/enums/index';
import { useOrgAssistConfig, useUpdateOrgAssistConfig } from '@/api/assistConfig';
import { useAuthStore } from '@/auth/authStore';
import { messageFor } from '@/lib/httpError';
import { useAlertStore } from '@/stores/alertStore';
import { PageHeader, Section, LoadingState, ErrorState, SecondaryButton, EditsOf, RefreshFailed } from '@/components/ui';
import { ModeRadioCards } from './ModeRadioCards';
import { ModeChangeConfirmModal } from './ModeChangeConfirmModal';
import { OrgKeyForm } from './OrgKeyForm';

export function AssistOrgConfigPage() {
  const { t } = useTranslation(['settings', 'common']);
  const { orgId = '' } = useParams<{ orgId: string }>();
  const cfg = useOrgAssistConfig(orgId);
  const update = useUpdateOrgAssistConfig(orgId);
  const isPlatformAdmin = useAuthStore((s) =>
    s.hasPermission(null, PermissionENUM.ASSIST_PLATFORM_CONFIGURE),
  );
  const pushAlert = useAlertStore((s) => s.push);
  const [pendingMode, setPendingMode] = useState<AssistModeENUM | null>(null);

  if (cfg.isPending) return <LoadingState label={t('common:status.loading')} />;
  if (!cfg.data) return <ErrorState title={t('state.networkError')} action={<SecondaryButton type="button" onClick={() => void cfg.refetch()}>{t('state.retry')}</SecondaryButton>} />;

  return (
    <div className="space-y-8">
      <PageHeader
        title={t('assist.orgConfig.page.title')}
        description={t('assist.orgConfig.page.description')}
      />
      <RefreshFailed query={cfg} />
      <ModeRadioCards
        current={cfg.data.mode}
        selected={cfg.data.mode}
        onSelect={(m) => {
          if (m !== cfg.data!.mode) setPendingMode(m);
        }}
        isPlatformAdmin={isPlatformAdmin}
      />
      {pendingMode && (
        <ModeChangeConfirmModal
          from={cfg.data.mode}
          to={pendingMode}
          onCancel={() => setPendingMode(null)}
          onConfirm={async () => {
            try {
              await update.mutateAsync({ mode: pendingMode });
              setPendingMode(null);
            } catch (err: unknown) {
              pushAlert({ variant: 'error', title: messageFor(err, t) });
            }
          }}
        />
      )}
      {cfg.data.mode === AssistModeENUM.ORG_KEY && (
        <Section title={t('assist.orgConfig.section.orgKey')}>
          <EditsOf query={cfg}><OrgKeyForm
            initial={cfg.data}
            isPending={update.isPending}
            onSubmit={async (body) => {
              try {
                await update.mutateAsync({ ...body });
              } catch (err: unknown) {
                pushAlert({ variant: 'error', title: messageFor(err, t) });
                // WEB-BUG-009: OrgKeyForm's own submit handler runs its
                // success-only side effects (clearing the typed API key)
                // unconditionally after `await onSubmit(...)` — it relies on
                // this rethrow to skip them on failure. Without it, a failed
                // save showed the error toast but still wiped the user's
                // typed key, forcing a full re-type.
                throw err;
              }
            }}
          /></EditsOf>
        </Section>
      )}
    </div>
  );
}
