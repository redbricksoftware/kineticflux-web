import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { isElevationCanceled } from '@/api/queryClient';
import { isSigningSecret, useFlowTriggers, useSetTriggerSigningSecret, vendorSecretOf } from '@/api/triggers';
import { useWebhookSecret } from '@/canvas/WebhookSecretCacheContext';
import { CompactDescription, CompactField, CompactLabel, Input, LoadFailed, SecondaryButton, UnsavedWork } from '@/components/ui';
import { messageFor } from '@/lib/httpError';
import { RotateApiKeyButton } from '../RotateApiKeyButton';
import { InputRow } from './inputs/InputRow';
import { MultilineStringInput } from './inputs/MultilineStringInput';

interface Props {
  orgId: string;
  flowId: string;
  vertexId: string;
  componentId: string;
  readOnly?: boolean;
}

/** The vendors for which there is a sentence that says where they show their secret. */
const VENDORS = ['airtable', 'clickup', 'hubspot', 'intercom', 'linear', 'monday', 'notion', 'shopify', 'slack', 'stripe', 'whatsapp', 'zendesk', 'zoom'];

/**
 * The signing secret of a trigger that a vendor calls. Either kineticflux makes it, shows it once
 * and can make a new one, or the vendor does, and a person enters it here (web-922-01). Which of
 * the two is known once the flow is saved with the trigger in it.
 */
export function SigningSecretBlock({ orgId, flowId, vertexId, componentId, readOnly }: Props) {
  const { t } = useTranslation('canvas');
  const madeHere = useWebhookSecret(vertexId);
  const triggers = useFlowTriggers(orgId, flowId);
  const trigger = triggers.data?.find((row) => row.vertexId === vertexId);
  const vendorSecret = trigger && vendorSecretOf(trigger);

  if (trigger && vendorSecret) {
    return <VendorSecretField orgId={orgId} flowId={flowId} triggerId={trigger.triggerId} isStored={vendorSecret.isStored} componentId={componentId} readOnly={readOnly} />;
  }
  if (trigger || madeHere) {
    return (
      <InputRow label={t('input.signingSecret.label')} required={false} info={t('input.signingSecret.info')}>
        <div className="flex items-start gap-2">
          <div className="flex-1">
            <MultilineStringInput
              value={madeHere ?? ''}
              placeholder={madeHere ? undefined : t('input.webhookSecret.masked')}
              onChange={() => {}}
              readOnly
              copyButton={!!madeHere}
              aria-label={t('input.signingSecret.label')}
            />
          </div>
          <RotateApiKeyButton orgId={orgId} flowId={flowId} vertexId={vertexId} readOnly={readOnly} />
        </div>
      </InputRow>
    );
  }
  return (
    <InputRow label={t('input.signingSecret.label')} required={false}>
      {triggers.isPending ? (
        <p className="text-xs text-muted-foreground">{t('status.loading', { ns: 'common' })}</p>
      ) : triggers.data === undefined ? (
        <LoadFailed query={triggers} />
      ) : (
        <p className="text-xs text-muted-foreground">{t('input.vendorSecret.saveFirst')}</p>
      )}
    </InputRow>
  );
}

function VendorSecretField({ orgId, flowId, triggerId, isStored, componentId, readOnly }: { orgId: string; flowId: string; triggerId: string; isStored: boolean; componentId: string; readOnly?: boolean }) {
  const { t } = useTranslation('canvas');
  const save = useSetTriggerSigningSecret(orgId, flowId);
  const [typed, setTyped] = useState('');
  const [error, setError] = useState<string>();
  const [isSaved, setIsSaved] = useState(false);
  const vendor = componentId.split('.')[0] ?? '';

  async function store() {
    const signingSecret = typed.trim();
    if (!signingSecret || save.isPending) return;
    if (!isSigningSecret(signingSecret)) {
      setError(t('input.vendorSecret.invalid'));
      return;
    }
    setError(undefined);
    try {
      await save.mutateAsync({ triggerId, signingSecret });
      setTyped('');
      setIsSaved(true);
    } catch (err) {
      if (!isElevationCanceled(err)) setError(isMadeHere(err) ? t('input.vendorSecret.saveAgain') : messageFor(err, t));
    } finally {
      save.reset();
    }
  }

  return (
    <CompactField className="text-[11px]">
      <UnsavedWork active={typed !== ''} />
      <CompactLabel className="font-medium text-fg">
        {t('input.signingSecret.label')}
      </CompactLabel>
      {/* The input is described by these: one of its own `aria-describedby` Headless UI drops. */}
      <CompactDescription className={isStored ? 'text-muted-fg' : 'text-amber-700 dark:text-amber-400'}>
        {t(isStored ? 'input.vendorSecret.stored' : 'input.vendorSecret.missing')}
      </CompactDescription>
      <div className="flex items-start gap-2">
        <Input
          type="password"
          // With "off" a password manager may fill in the person's own login (web-925-02).
          autoComplete="new-password"
          value={typed}
          disabled={readOnly}
          readOnly={save.isPending}
          invalid={!!error}
          onChange={(e) => {
            setTyped(e.target.value);
            setError(undefined);
            setIsSaved(false);
          }}
          onKeyDown={(e) => {
            if (e.key !== 'Enter' || e.nativeEvent.isComposing) return;
            e.preventDefault();
            void store();
          }}
        />
        <SecondaryButton type="button" disabled={readOnly || !typed.trim() || save.isPending} onClick={() => void store()}>
          {t(save.isPending ? 'input.vendorSecret.saving' : 'input.vendorSecret.save')}
        </SecondaryButton>
      </div>
      {error && (
        <CompactDescription role="alert" className="text-red-600 dark:text-red-400">
          {error}
        </CompactDescription>
      )}
      <p role="status" className="text-muted-fg">
        {isSaved && t('input.vendorSecret.saved')}
      </p>
      <CompactDescription className="text-muted-fg">
        {t(`input.vendorSecret.where.${VENDORS.includes(vendor) ? vendor : 'other'}`)}
      </CompactDescription>
    </CompactField>
  );
}

/** svc learns with the next save of the flow that the vendor makes the secret of a trigger. */
function isMadeHere(err: unknown): boolean {
  return (err as { response?: { data?: { error?: unknown } } } | null)?.response?.data?.error === 'trigger_secret_is_platform_minted';
}
