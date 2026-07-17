import { useTranslation } from 'react-i18next';
import { AssistModeENUM } from '@kineticflux/shared-dto/enums/assistMode.enum';
import { AssistProviderENUM } from '@kineticflux/shared-dto/enums/assistProvider.enum';
import { PermissionENUM } from '@kineticflux/shared-dto/enums/index';
import { AppLink, StatusBadge } from '@/components/ui';
import { useOrgAssistConfig } from '@/api/assistConfig';
import { useAuthStore } from '@/auth/authStore';

const MODE_INTENT: Record<AssistModeENUM, 'success' | 'info' | 'neutral'> = {
  [AssistModeENUM.PLATFORM_KEY]: 'success',
  [AssistModeENUM.ORG_KEY]: 'info',
  [AssistModeENUM.DISABLED]: 'neutral',
};

export interface AssistCardProps {
  orgId: string;
}

export function AssistCard({ orgId }: AssistCardProps) {
  const { t } = useTranslation('admin');
  // Platform-level grant only (organizationId === null): org-scoped admins
  // manage Assist from their own settings page, not the admin console.
  const canView = useAuthStore((s) =>
    s.hasPermission(null, PermissionENUM.ASSIST_PLATFORM_CONFIGURE),
  );
  // Disable the query (orgId=undefined) when hidden so the card never fires
  // a request it isn't allowed to render.
  const { data, isLoading, isError } = useOrgAssistConfig(canView ? orgId : undefined);

  const modeLabels: Record<AssistModeENUM, string> = {
    [AssistModeENUM.PLATFORM_KEY]: t('orgSettings.assist.mode.platformKey'),
    [AssistModeENUM.ORG_KEY]: t('orgSettings.assist.mode.orgKey'),
    [AssistModeENUM.DISABLED]: t('orgSettings.assist.mode.disabled'),
  };
  const providerLabels: Record<AssistProviderENUM, string> = {
    [AssistProviderENUM.ANTHROPIC]: t('orgSettings.assist.provider.anthropic'),
    [AssistProviderENUM.OLLAMA]: t('orgSettings.assist.provider.ollama'),
    [AssistProviderENUM.OPENAI]: t('orgSettings.assist.provider.openai'),
  };

  if (!canView) return null;

  return (
    <div className="rounded-lg border border-border bg-bg shadow-sm" data-testid="assist-card">
      <div className="p-6">
        <h3 className="text-lg font-semibold leading-none tracking-tight">
          {t('orgSettings.assist.title')}
        </h3>
        <p className="mt-1 text-sm text-muted-fg">{t('orgSettings.assist.description')}</p>
      </div>
      <div className="space-y-4 p-6 pt-0">
        {isLoading && <p className="text-sm text-muted-fg">{t('orgSettings.assist.loading')}</p>}
        {isError && <p className="text-sm text-muted-fg">{t('orgSettings.assist.loadError')}</p>}
        {data && (
          <>
            <div>
              <StatusBadge intent={MODE_INTENT[data.mode]}>{modeLabels[data.mode]}</StatusBadge>
            </div>
            {data.mode === AssistModeENUM.ORG_KEY && (
              <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
                {data.provider && (
                  <>
                    <dt className="text-muted-fg">{t('orgSettings.assist.providerLabel')}</dt>
                    <dd>{providerLabels[data.provider]}</dd>
                  </>
                )}
                {data.modelId && (
                  <>
                    <dt className="text-muted-fg">{t('orgSettings.assist.modelLabel')}</dt>
                    <dd className="font-mono">{data.modelId}</dd>
                  </>
                )}
                <dt className="text-muted-fg">{t('orgSettings.assist.keyLabel')}</dt>
                <dd>{data.hasApiKey ? t('orgSettings.assist.keySet') : t('orgSettings.assist.keyMissing')}</dd>
              </dl>
            )}
            <div>
              <AppLink href={`/organizations/${orgId}/settings/assist`}>
                {t('orgSettings.assist.manageLink')}
              </AppLink>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
