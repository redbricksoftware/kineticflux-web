import { useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { PermissionENUM } from '@kineticflux/shared-dto/enums/index';
import type { UpdateCreditPolicyDTO } from '@kineticflux/shared-dto/token-svc/creditPolicy.dto';
import { useAuthStore } from '@/auth/authStore';
import { useCreditPolicy, useUpdateCreditPolicy } from '@/api/credits/useCreditPolicy';
import { messageFor } from '@/lib/httpError';
import { useAlertStore } from '@/stores/alertStore';
import {
  Section,
  Text,
  Field,
  Label,
  Input,
  ErrorMessage,
  SaveButton,
  LoadingState,
  ErrorState,
  SecondaryButton,
  EditsOf,
  UnsavedForm,
} from '@/components/ui';

export interface CreditVelocityCapsFormProps {
  orgId: string;
}

interface FormValues {
  dailyWarningCredits: string;
  dailyCutoffCredits: string;
  weeklyWarningCredits: string;
  weeklyCutoffCredits: string;
}

const WINDOWS = ['daily', 'weekly'] as const;
type Window = (typeof WINDOWS)[number];

const emptyValues: FormValues = {
  dailyWarningCredits: '',
  dailyCutoffCredits: '',
  weeklyWarningCredits: '',
  weeklyCutoffCredits: '',
};

/** The DTO fields are bigint strings, so only digits are acceptable — a browser
 * number input will happily yield '1.5' or '1e3'. */
const INTEGER_RE = /^\d+$/;

/**
 * Org-facing sub-period spend caps, denominated in credits. Replaces the
 * retired cents-denominated `OrgBudgetSettingsForm`.
 *
 * These four fields are ORG_BUDGET_MANAGE-class, NOT billing terms: svc's
 * `PLATFORM_ONLY_CREDIT_POLICY_FIELDS` split (org-token-svc.controller.ts)
 * deliberately excludes them, so an org admin holding ORG_BUDGET_MANAGE may
 * PATCH them without PLATFORM_ADMIN. The route gate on this page is
 * BILLING_MANAGE, which is a DIFFERENT permission — a user can hold one
 * without the other — so the form gates itself on the permission the endpoint
 * actually requires rather than assuming the route's.
 *
 * NULL means "no cap for this window", which is the state every org starts in.
 */
export function CreditVelocityCapsForm({ orgId }: CreditVelocityCapsFormProps) {
  const { t } = useTranslation('settings');
  const hasPermission = useAuthStore((s) => s.hasPermission);
  const canManage =
    hasPermission(orgId, PermissionENUM.ORG_BUDGET_MANAGE) ||
    hasPermission(orgId, PermissionENUM.PLATFORM_ADMIN);

  const { data, isLoading, isError, error, refetch } = useCreditPolicy(orgId);
  const update = useUpdateCreditPolicy(orgId);
  const pushAlert = useAlertStore((s) => s.push);

  const {
    register,
    handleSubmit,
    reset,
    setError,
    clearErrors,
    formState: { errors, isDirty },
  } = useForm<FormValues>({ defaultValues: emptyValues });

  useEffect(() => {
    if (data == null) {
      reset(emptyValues);
      return;
    }
    reset({
      dailyWarningCredits: data.dailyWarningCredits ?? '',
      dailyCutoffCredits: data.dailyCutoffCredits ?? '',
      weeklyWarningCredits: data.weeklyWarningCredits ?? '',
      weeklyCutoffCredits: data.weeklyCutoffCredits ?? '',
    }, { keepDirtyValues: true }); // a refetch must not take away what is being typed
  }, [data, reset]);

  const onSubmit = (values: FormValues) => {
    for (const w of WINDOWS) {
      clearErrors([`${w}WarningCredits` as keyof FormValues, `${w}CutoffCredits` as keyof FormValues]);
    }

    let invalid = false;
    for (const w of WINDOWS) {
      const warnKey = `${w}WarningCredits` as keyof FormValues;
      const cutKey = `${w}CutoffCredits` as keyof FormValues;
      const warn = values[warnKey];
      const cut = values[cutKey];
      const warnSet = warn !== '';
      const cutSet = cut !== '';

      if (warnSet && !INTEGER_RE.test(warn)) {
        setError(warnKey, { type: 'integer', message: t('billing.velocity.errorNotInteger') });
        invalid = true;
      }
      if (cutSet && !INTEGER_RE.test(cut)) {
        setError(cutKey, { type: 'integer', message: t('billing.velocity.errorNotInteger') });
        invalid = true;
      }
      // A warning with no cutoff would alert about a bound that never binds;
      // a cutoff with no warning refuses runs with no prior notice.
      if (warnSet !== cutSet) {
        setError(warnSet ? cutKey : warnKey, {
          type: 'pair',
          message: t('billing.velocity.errorPairRequired'),
        });
        invalid = true;
        continue;
      }
      if (warnSet && cutSet && INTEGER_RE.test(warn) && INTEGER_RE.test(cut) && BigInt(warn) > BigInt(cut)) {
        setError(warnKey, { type: 'order', message: t('billing.velocity.errorWarningGtCutoff') });
        invalid = true;
      }
    }
    if (invalid) return;

    // Only the four velocity fields are sent. Including any of the six
    // PLATFORM_ONLY_CREDIT_POLICY_FIELDS would 403 the whole PATCH for exactly
    // the org admins this form exists for.
    const body: UpdateCreditPolicyDTO = {
      dailyWarningCredits: values.dailyWarningCredits || null,
      dailyCutoffCredits: values.dailyCutoffCredits || null,
      weeklyWarningCredits: values.weeklyWarningCredits || null,
      weeklyCutoffCredits: values.weeklyCutoffCredits || null,
    };

    update.mutate(body, {
      onSuccess: () => reset(values),
      onError: (err: unknown) => {
        pushAlert({ variant: 'error', title: messageFor(err, t) });
      },
    });
  };

  if (isLoading) {
    return (
      <Section title={t('billing.velocity.title')}>
        <LoadingState label={t('state.loading')} />
      </Section>
    );
  }

  if (isError && !data) {
    return (
      <Section title={t('billing.velocity.title')}>
        <ErrorState
          title={t('state.networkError')}
          action={
            <SecondaryButton type="button" onClick={() => void refetch()}>
              {t('state.retry')}
            </SecondaryButton>
          }
        />
      </Section>
    );
  }

  return (
    <Section title={t('billing.velocity.title')}>
      <UnsavedForm active={isDirty} />
      <Text className="mb-3">{t('billing.velocity.subtitle')}</Text>
      {!canManage && (
        <Text className="mb-3 text-xs text-zinc-500 dark:text-zinc-400">
          {t('billing.velocity.readOnlyHint')}
        </Text>
      )}
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-3">
        {WINDOWS.map((w: Window) => (
          <div key={w} className="grid grid-cols-2 gap-3">
            <Field>
              <Label htmlFor={`${w}-warning-credits`} className="text-xs">
                {t(`billing.velocity.${w}`)} — {t('billing.velocity.warningLabel')}
              </Label>
              <Input
                id={`${w}-warning-credits`}
                type="number"
                min={0}
                disabled={!canManage}
                invalid={!!errors[`${w}WarningCredits` as keyof FormValues]}
                {...register(`${w}WarningCredits` as keyof FormValues)}
              />
              {errors[`${w}WarningCredits` as keyof FormValues] && (
                <ErrorMessage>
                  {errors[`${w}WarningCredits` as keyof FormValues]?.message}
                </ErrorMessage>
              )}
            </Field>
            <Field>
              <Label htmlFor={`${w}-cutoff-credits`} className="text-xs">
                {t(`billing.velocity.${w}`)} — {t('billing.velocity.cutoffLabel')}
              </Label>
              <Input
                id={`${w}-cutoff-credits`}
                type="number"
                min={0}
                disabled={!canManage}
                invalid={!!errors[`${w}CutoffCredits` as keyof FormValues]}
                {...register(`${w}CutoffCredits` as keyof FormValues)}
              />
              {errors[`${w}CutoffCredits` as keyof FormValues] && (
                <ErrorMessage>
                  {errors[`${w}CutoffCredits` as keyof FormValues]?.message}
                </ErrorMessage>
              )}
            </Field>
          </div>
        ))}
        <Text className="text-xs">{t('billing.velocity.creditsHint')}</Text>
        {canManage && (
          <div className="flex items-center gap-2">
            <EditsOf query={{ error }}><SaveButton disabled={update.isPending}>{t('billing.velocity.save')}</SaveButton></EditsOf>
            {update.isSuccess && (
              <span className="text-xs text-green-600 dark:text-green-400">
                {t('billing.velocity.saved')}
              </span>
            )}
          </div>
        )}
      </form>
    </Section>
  );
}
