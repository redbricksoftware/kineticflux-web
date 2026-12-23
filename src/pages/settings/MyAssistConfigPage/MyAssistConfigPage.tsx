import { useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { useMyAssistConfig, useMyAssistModels, useUpdateMyAssistConfig, useDeleteMyAssistConfig } from '@/api/assistConfig';
import { messageFor } from '@/lib/httpError';
import { useAlertStore } from '@/stores/alertStore';
import { PageHeader, Section, LoadingState, ErrorState, SecondaryButton, EditsOf, RefreshFailed } from '@/components/ui';
import { MyAssistKeyForm } from './MyAssistKeyForm';

export function MyAssistConfigPage() {
  const { t } = useTranslation(['assist-settings', 'settings']);
  const { orgId = '' } = useParams<{ orgId: string }>();
  const cfg = useMyAssistConfig(orgId);
  const models = useMyAssistModels(orgId);
  const update = useUpdateMyAssistConfig(orgId);
  const remove = useDeleteMyAssistConfig(orgId);
  const pushAlert = useAlertStore((s) => s.push);

  if (cfg.isPending) return <LoadingState label={t('settings:state.loading')} />;
  if (!cfg.data)
    return (
      <ErrorState
        title={t('settings:state.networkError')}
        action={
          <SecondaryButton type="button" onClick={() => void cfg.refetch()}>
            {t('settings:state.retry')}
          </SecondaryButton>
        }
      />
    );

  return (
    <div className="space-y-8">
      <PageHeader title={t('title')} description={t('description')} />
      <RefreshFailed query={cfg} />
      <Section>
        <EditsOf query={cfg}><MyAssistKeyForm
          initial={cfg.data}
          models={models.data ?? []}
          isPending={update.isPending}
          isRemoving={remove.isPending}
          onSubmit={async ({ provider, modelId, apiKey, baseUrl }) => {
            try {
              await update.mutateAsync({ provider, modelId, apiKey, baseUrl });
              pushAlert({ variant: 'success', title: t('toast.saved') });
            } catch (err: unknown) {
              pushAlert({ variant: 'error', title: messageFor(err, t) });
              // WEB-BUG-010: MyAssistKeyForm's submit handler clears the typed
              // API key unconditionally after `await onSubmit(...)` — it
              // relies on this rethrow to skip that on failure. Without it, a
              // failed save showed the error toast but still wiped the typed
              // key, forcing a full re-type.
              throw err;
            }
          }}
          onRemove={async () => {
            try {
              await remove.mutateAsync();
              pushAlert({ variant: 'success', title: t('toast.removed') });
            } catch (err: unknown) {
              pushAlert({ variant: 'error', title: messageFor(err, t) });
            }
          }}
        /></EditsOf>
      </Section>
    </div>
  );
}
