import { useTranslation } from 'react-i18next';
import { PermissionENUM } from '@kineticflux/shared-dto/enums/index';
import { useAgentSecretDelivery, useSetAgentSecretDelivery } from '@/api/agents/agentSecrets';
import { useAuthStore } from '@/auth/authStore';
import { Banner, Description, Field, Label, LoadFailed, RefreshFailed, Section, Switch } from '@/components/ui';
import { httpStatusOf, messageFor } from '@/lib/httpError';
import { useAlertStore } from '@/stores/alertStore';

/** Whether saved secrets go to the agents of the organization (D16). Off until somebody turns it on. */
export function SecretDelivery({ orgId }: { orgId: string }) {
  const { t } = useTranslation('settings');
  const pushAlert = useAlertStore((s) => s.push);
  const has = useAuthStore((s) => s.hasPermission);
  const query = useAgentSecretDelivery(orgId);
  const save = useSetAgentSecretDelivery(orgId);

  if (!query.data) {
    // An older svc takes the word in the address for the id of an agent.
    const isUnknown = [400, 403, 404].includes(httpStatusOf(query.error) ?? 0);
    return query.isError && !isUnknown ? <LoadFailed query={query} title={t('agents.secrets.couldNotLoad')} /> : null;
  }

  const { enabled, available, agentsWithoutKey } = query.data;
  const mayChange = has(orgId, PermissionENUM.AGENT_UPDATE) && has(orgId, PermissionENUM.SECRET_MANAGE);

  return (
    <Section title={t('agents.secrets.title')}>
      <div className="mb-6 space-y-3">
        <RefreshFailed query={query} />
        <Field className="flex items-start justify-between gap-6">
          <div>
            <Label>{t('agents.secrets.switch')}</Label>
            <Description>{t('agents.secrets.description')}</Description>
          </div>
          <Switch
            checked={enabled}
            disabled={!mayChange || save.isPending || (!available && !enabled)}
            onChange={(next: boolean) => save.mutate(next, { onError: (err) => pushAlert({ variant: 'error', title: messageFor(err, t) }) })}
          />
        </Field>
        {!available ? (
          <Banner intent="info">{t('agents.secrets.notYet')}</Banner>
        ) : (
          !mayChange && <p className="text-xs text-muted-fg">{t('agents.secrets.needsPermission')}</p>
        )}
        {enabled && agentsWithoutKey.length > 0 && (
          <Banner intent="warning">
            {t('agents.secrets.withoutKey', { count: agentsWithoutKey.length, names: agentsWithoutKey.map(({ name }) => name).join(', ') })}
          </Banner>
        )}
      </div>
    </Section>
  );
}
