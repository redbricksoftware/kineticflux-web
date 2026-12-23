import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Field, Label, Input, SaveButton, Banner, Text, LoadFailed, RefreshFailed } from '@/components/ui';
import { usePeg, useSetPeg } from '@/api/flux/useFluxPricing';
import { useAuthStore } from '@/auth/authStore';
import { useAlertStore } from '@/stores/alertStore';
import { messageFor } from '@/lib/httpError';
import { formatMicroCentsUsd } from './formatMicroCentsUsd';

/**
 * Credit-peg section (spec §2.1): shows the currently-effective peg and an
 * append-only "set new peg" form. Pegs are effective-dated and immutable —
 * there is no edit/delete, only a new row that becomes effective at
 * `effectiveFrom`.
 */
export function PegPanel() {
  const { t } = useTranslation('flux');
  const pushAlert = useAlertStore((s) => s.push);
  const userId = useAuthStore((s) => s.user?.userId);
  const query = usePeg();
  const { data: peg, isLoading, isError } = query;
  const setPeg = useSetPeg();

  const [creditValueMicroCents, setCreditValueMicroCents] = useState('');
  const [effectiveFrom, setEffectiveFrom] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  function handleSubmit() {
    setFormError(null);
    setPeg.mutate(
      {
        creditValueMicroCents,
        effectiveFrom: new Date(effectiveFrom).toISOString(),
        createdBy: userId,
      },
      {
        onSuccess: () => {
          pushAlert({ variant: 'success', title: t('pricing.peg.toastSet') });
          setCreditValueMicroCents('');
          setEffectiveFrom('');
        },
        onError: (err) => setFormError(messageFor(err, t)),
      },
    );
  }

  return (
    <div className="space-y-3 rounded-lg border border-zinc-950/10 p-4 dark:border-white/10">
      <Text className="font-medium text-fg">{t('pricing.peg.title')}</Text>

      <RefreshFailed query={query} />
      {isError && !peg ? (
        <LoadFailed query={query} title={t('pricing.peg.couldNotLoad')} />
      ) : (
        <div>
          <span className="text-xs text-muted-fg">{t('pricing.peg.current')}</span>
          <div className="text-lg font-semibold tabular-nums">
            {isLoading ? '…' : peg ? formatMicroCentsUsd(Number(peg.creditValueMicroCents)) : t('pricing.peg.noPeg')}
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-end gap-3">
        <Field>
          <Label htmlFor="peg-creditValue">{t('pricing.peg.creditValueMicroCents')}</Label>
          <Input
            id="peg-creditValue"
            type="number"
            min={0}
            value={creditValueMicroCents}
            onChange={(e) => setCreditValueMicroCents(e.target.value)}
          />
        </Field>
        <Field>
          <Label htmlFor="peg-effectiveFrom">{t('pricing.peg.effectiveFrom')}</Label>
          <Input
            id="peg-effectiveFrom"
            type="datetime-local"
            value={effectiveFrom}
            onChange={(e) => setEffectiveFrom(e.target.value)}
          />
        </Field>
        <SaveButton
          type="button"
          onClick={handleSubmit}
          disabled={setPeg.isPending || !creditValueMicroCents || !effectiveFrom}
        >
          {setPeg.isPending ? t('pricing.peg.setting') : t('pricing.peg.setPeg')}
        </SaveButton>
      </div>
      {formError && (
        <div role="alert">
          <Banner intent="danger">{formError}</Banner>
        </div>
      )}
    </div>
  );
}
