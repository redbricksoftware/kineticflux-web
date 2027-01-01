import { useState } from 'react';
import { Trash2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { messageFor, refusalReasonOf } from '@/lib/httpError';
import { PermissionENUM, SecretKindENUM } from '@kineticflux/shared-dto/enums/index';
import { useActiveOrgId } from '@/auth/useActiveOrgId';
import { useAuthStore } from '@/auth/authStore';
import { useAlertStore } from '@/stores/alertStore';
import { useSecretRefs, useCreateSecretRef, useSetSecretRefAllowedOnAgents } from '@/api/secret-refs/useSecretRefs';
import { DeleteSecretRefModal } from '@/modals/DeleteSecretRefModal';
import { formatDateOnly } from '@/i18n/formatters';
import { classifySecretOrigin, type PlatformSecretPurpose } from './secretOrigin';
import {
  Badge,
  PageHeader,
  PrimaryButton,
  SaveButton,
  CancelButton,
  IconButton,
  FormDialog,
  Checkbox,
  Description,
  Field,
  Label,
  Input,
  LoadFailed,
  RefreshFailed,
  Select,
  Switch,
  Textarea,
} from '@/components/ui';

const KIND_TRANSLATION_KEYS: Record<SecretKindENUM, string> = {
  [SecretKindENUM.API_KEY]: 'secrets.kind.apiKey',
  [SecretKindENUM.OAUTH_TOKEN]: 'secrets.kind.oauthToken',
  [SecretKindENUM.DB_PASSWORD]: 'secrets.kind.dbPassword',
  [SecretKindENUM.WEBHOOK_SECRET]: 'secrets.kind.webhookSecret',
  [SecretKindENUM.POLLING_SECRET]: 'secrets.kind.pollingSecret',
  [SecretKindENUM.GENERIC]: 'secrets.kind.generic',
};

interface AddSecretModalProps {
  open: boolean;
  orgId: string;
  /** svc knows which secrets may go to on-prem agents. */
  knowsAgents: boolean;
  onClose: () => void;
}

function AddSecretModal({ open, orgId, knowsAgents, onClose }: AddSecretModalProps) {
  const { t } = useTranslation(['settings', 'common']);
  const [name, setName] = useState('');
  const [value, setValue] = useState('');
  // A password field is one line: the browser would drop the line breaks of a key.
  const [multiline, setMultiline] = useState(false);
  const [kind, setKind] = useState<SecretKindENUM>(SecretKindENUM.API_KEY);
  const [allowedOnAgents, setAllowedOnAgents] = useState(false);
  const [error, setError] = useState('');

  const create = useCreateSecretRef(orgId);
  const pushAlert = useAlertStore((s) => s.push);

  function handleClose() {
    setName('');
    setValue('');
    setMultiline(false);
    setKind(SecretKindENUM.API_KEY);
    setAllowedOnAgents(false);
    setError('');
    onClose();
  }

  function handlePaste(e: React.ClipboardEvent<HTMLInputElement>) {
    const text = e.clipboardData.getData('text');
    if (!/[\r\n]/.test(text.trim())) return;
    e.preventDefault();
    const { selectionStart, selectionEnd } = e.currentTarget;
    setValue(value.slice(0, selectionStart ?? value.length) + text + value.slice(selectionEnd ?? value.length));
    setMultiline(true);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) { setError(t('settings:secrets.create.errorNameRequired')); return; }
    if (!value.trim()) { setError(t('settings:secrets.create.errorValueRequired')); return; }
    setError('');
    try {
      // WEB-BUG-023: the trim above is for the empty-check ONLY. The value
      // itself must go through byte-exact — leading/trailing whitespace can
      // be significant in a credential (e.g. a DB_PASSWORD or GENERIC secret),
      // and silently stripping it stores a secret that doesn't match what the
      // user pasted, failing at runtime with a misleading auth error. Only
      // the name (a display label, not a credential) is safe to trim.
      await create.mutateAsync({ name: name.trim(), value, kind, ...(allowedOnAgents && { allowedOnAgents }) });
      pushAlert({ variant: 'success', title: t('settings:secrets.create.toastCreated') });
      handleClose();
    } catch (err: unknown) {
      setError(refusalReasonOf(err, t) ?? t('settings:secrets.create.errorSaveFailed'));
    }
  }

  return (
    <FormDialog
      open={open}
      onClose={handleClose}
      title={t('settings:secrets.create.title')}
      footer={
        <>
          <CancelButton onClick={handleClose}>
            {t('common:actions.cancel')}
          </CancelButton>
          <SaveButton type="submit" disabled={create.isPending || !name.trim() || !value.trim()} form="add-secret-form">
            {create.isPending ? t('common:actions.saving') : t('common:actions.save')}
          </SaveButton>
        </>
      }
    >
      <form id="add-secret-form" onSubmit={(e) => { void handleSubmit(e); }} className="flex flex-col gap-4">
        <Field>
          <Label htmlFor="secret-name">{t('settings:secrets.create.nameLabel')}</Label>
          <Input
            id="secret-name"
            placeholder={t('settings:secrets.create.namePlaceholder')}
            value={name}
            onChange={(e) => setName(e.target.value)}
            autoFocus
            autoComplete="off"
            spellCheck={false}
          />
        </Field>
        <Field>
          <Label htmlFor="secret-kind">{t('settings:secrets.list.column.kind')}</Label>
          <Select
            id="secret-kind"
            value={kind}
            onChange={(e) => setKind(e.target.value as SecretKindENUM)}
          >
            {Object.values(SecretKindENUM).map((k) => (
              <option key={k} value={k}>{t(`settings:${KIND_TRANSLATION_KEYS[k]}`)}</option>
            ))}
          </Select>
        </Field>
        <Field>
          <Label htmlFor="secret-value">{t('settings:secrets.create.valueLabel')}</Label>
          {multiline ? (
            <Textarea
              id="secret-value"
              value={value}
              onChange={(e) => setValue(e.target.value)}
              rows={6}
              autoFocus
              autoComplete="off"
              autoCapitalize="off"
              autoCorrect="off"
              spellCheck={false}
              className="[&_textarea]:font-mono [&_textarea]:[-webkit-text-security:disc]"
            />
          ) : (
            <Input
              id="secret-value"
              type="password"
              placeholder={t('settings:secrets.create.valuePlaceholder')}
              value={value}
              onChange={(e) => setValue(e.target.value)}
              onPaste={handlePaste}
              autoComplete="new-password"
              spellCheck={false}
            />
          )}
        </Field>
        {knowsAgents && (
          <Field className="flex items-start gap-3">
            <Checkbox checked={allowedOnAgents} onChange={setAllowedOnAgents} className="mt-1" />
            <div>
              <Label>{t('settings:secrets.agents.allow')}</Label>
              <Description>{t('settings:secrets.agents.help')}</Description>
            </div>
          </Field>
        )}
        {error && <p className="text-sm text-destructive">{error}</p>}
      </form>
    </FormDialog>
  );
}

export function SecretsPage() {
  const { t } = useTranslation(['settings', 'common']);
  const orgId = useActiveOrgId() ?? '';
  // No active org (e.g. a platform/super admin not impersonating any org).
  // Secrets are org-scoped — block creation rather than silently no-oping
  // on an empty orgId. Mirrors the FlowsListPage pattern.
  const hasOrg = orgId.length > 0;
  const query = useSecretRefs(orgId);
  const { data: secrets, isLoading } = query;

  // An older svc does not say it of any secret; without secrets, nobody knows.
  const knowsAgents = !secrets?.some((s) => s.allowedOnAgents === undefined);
  const hasAgentsColumn = knowsAgents && !!secrets?.length;
  const mayAllow = useAuthStore((s) => s.hasPermission(orgId, PermissionENUM.SECRET_MANAGE));
  const allow = useSetSecretRefAllowedOnAgents(orgId);
  const pushAlert = useAlertStore((s) => s.push);

  const [addOpen, setAddOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<{ secretRefId: string; name: string; purpose?: PlatformSecretPurpose | null } | null>(null);

  return (
    <div>
      <PageHeader
        title={t('settings:secrets.page.title')}
        description={t('settings:secrets.page.description')}
        actions={
          <PrimaryButton
            onClick={() => setAddOpen(true)}
            disabled={!hasOrg}
            title={hasOrg ? undefined : t('settings:secrets.create.noOrgHint')}
          >
            {t('settings:secrets.list.newSecret')}
          </PrimaryButton>
        }
      />

      {!hasOrg && (
        <p className="text-sm text-muted-foreground mt-4">{t('settings:secrets.page.noOrgHint')}</p>
      )}

      {isLoading && (
        <p className="text-sm text-muted-foreground mt-6">{t('common:status.loading')}</p>
      )}

      {query.isError && !secrets && <LoadFailed query={query} />}
      <RefreshFailed query={query} />

      {secrets?.length === 0 && (
        <div className="mt-12 flex flex-col items-center gap-3 text-muted-foreground">
          <p className="text-sm">{t('settings:secrets.list.empty.description')}</p>
        </div>
      )}

      {secrets && secrets.length > 0 && (
        <div className="mt-6 overflow-x-auto rounded-lg border border-border">
          <table className="w-full min-w-[560px] text-sm">
            <thead>
              <tr className="border-b border-border bg-muted/40">
                <th className="px-4 py-2.5 text-left font-medium text-muted-foreground">{t('settings:secrets.list.column.name')}</th>
                <th className="px-4 py-2.5 text-left font-medium text-muted-foreground">{t('settings:secrets.list.column.kind')}</th>
                <th className="px-4 py-2.5 text-left font-medium text-muted-foreground">{t('settings:secrets.create.valueLabel')}</th>
                <th className="px-4 py-2.5 text-left font-medium text-muted-foreground">{t('common:label.created')}</th>
                {hasAgentsColumn && <th className="px-4 py-2.5 text-left font-medium text-muted-foreground">{t('settings:secrets.agents.column')}</th>}
                <th className="px-4 py-2.5 text-right font-medium text-muted-foreground">{t('common:label.actions')}</th>
              </tr>
            </thead>
            <tbody>
              {secrets.map((s) => {
                const origin = classifySecretOrigin(s);
                return (
                <tr key={s.secretRefId} className="border-b border-border last:border-0 hover:bg-muted/30">
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-mono text-xs">{s.name}</span>
                      {origin.managedByPlatform && origin.purpose && (
                        <Badge color="zinc" className="shrink-0">
                          {t('settings:secrets.platform.badge')}
                        </Badge>
                      )}
                    </div>
                    {origin.managedByPlatform && origin.purpose && (
                      <p className="mt-0.5 font-sans text-xs text-muted-foreground">
                        {t(`settings:secrets.platform.purpose.${origin.purpose}`)}
                      </p>
                    )}
                  </td>
                  <td className="px-4 py-3 text-muted-foreground">{t(`settings:${KIND_TRANSLATION_KEYS[s.kind] ?? 'secrets.kind.generic'}`)}</td>
                  <td className="px-4 py-3 text-muted-foreground font-mono text-xs">
                    <span title={t('settings:secrets.vaultManaged')}>••••••••</span>
                  </td>
                  <td className="px-4 py-3 text-muted-foreground">{formatDateOnly(s.createdAt as string | null)}</td>
                  {hasAgentsColumn && (
                    <td className="px-4 py-3">
                      {s.bindable === false ? (
                        <span className="text-xs text-muted-foreground">{t('settings:secrets.agents.notForSteps')}</span>
                      ) : s.allowedOnAgents == null ? (
                        <span className="text-xs text-muted-foreground">—</span>
                      ) : (
                        <Switch
                          aria-label={t('settings:secrets.agents.allowNamed', { name: s.name })}
                          checked={s.allowedOnAgents === true}
                          disabled={!mayAllow || allow.isPending}
                          onChange={(allowed: boolean) =>
                            allow.mutate({ secretRefId: s.secretRefId, allowed }, { onError: (err) => pushAlert({ variant: 'error', title: messageFor(err, t) }) })
                          }
                        />
                      )}
                    </td>
                  )}
                  <td className="px-4 py-3 text-right">
                    <IconButton
                      aria-label={t('common:actions.delete') + ' ' + s.name}
                      onClick={() => setDeleteTarget({ secretRefId: s.secretRefId, name: s.name, purpose: origin.purpose })}
                    >
                      <Trash2 data-slot="icon" size={14} />
                    </IconButton>
                  </td>
                </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <AddSecretModal open={addOpen} orgId={orgId} knowsAgents={knowsAgents} onClose={() => setAddOpen(false)} />

      {deleteTarget && (
        <DeleteSecretRefModal
          open={deleteTarget !== null}
          onClose={() => setDeleteTarget(null)}
          orgId={orgId}
          target={deleteTarget}
        />
      )}
    </div>
  );
}
