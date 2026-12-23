import { useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { PermissionENUM } from '@kineticflux/shared-dto/enums/index';
import { BillingModeENUM } from '@kineticflux/shared-dto/enums/billingMode.enum';
import { CreditBillingPeriodENUM } from '@kineticflux/shared-dto/enums/creditBillingPeriod.enum';
import type { UpdateCreditPolicyDTO } from '@kineticflux/shared-dto/token-svc/creditPolicy.dto';
import { useAuthStore } from '@/auth/authStore';
import { useCreditPolicy, useUpdateCreditPolicy } from '@/api/credits/useCreditPolicy';
import { WaitingTermsNotice } from '@/components/WaitingTermsNotice';
import { messageFor } from '@/lib/httpError';
import { useAlertStore } from '@/stores/alertStore';
import {
  Section,
  Text,
  Field,
  Label,
  Input,
  Select,
  ErrorMessage,
  SaveButton,
  LoadingState,
  ErrorState,
  SecondaryButton,
  EditsOf,
  UnsavedWork,
} from '@/components/ui';

export interface CreditPolicyFormProps {
  orgId: string;
}

interface FormValues {
  billingMode: BillingModeENUM;
  billingPeriod: CreditBillingPeriodENUM;
  allotmentCredits: string;
  overageCapCredits: string;
  rolloverPercent: string;
  negotiatedOverageRateMicroCents: string;
  /** Comma-separated in the UI; parsed to `number[]` on submit. */
  thresholdPercents: string;
}

const emptyValues: FormValues = {
  billingMode: BillingModeENUM.PREPAID,
  billingPeriod: CreditBillingPeriodENUM.MONTHLY,
  allotmentCredits: '',
  overageCapCredits: '',
  rolloverPercent: '0',
  negotiatedOverageRateMicroCents: '',
  thresholdPercents: '',
};

const THRESHOLD_INT_RE = /^\d+$/;

export function CreditPolicyForm({ orgId }: CreditPolicyFormProps) {
  const { t } = useTranslation(['settings']);
  const hasPermission = useAuthStore((s) => s.hasPermission);
  // PLATFORM_ADMIN-only fields per UpdateCreditPolicyDTO (billingMode,
  // billingPeriod, allotmentCredits, overageCapCredits, rolloverPercent,
  // negotiatedOverageRateMicroCents); thresholdPercents alone is
  // ORG_BUDGET_MANAGE — svc's proxy (Task 9) enforces this split server-side,
  // this mirrors it client-side so a non-platform-admin never even attempts
  // to send the billing-terms fields.
  const isPlatformAdmin = hasPermission(orgId, PermissionENUM.PLATFORM_ADMIN);
  const canManageThresholds = isPlatformAdmin || hasPermission(orgId, PermissionENUM.ORG_BUDGET_MANAGE);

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
      billingMode: data.billingMode,
      billingPeriod: data.billingPeriod,
      allotmentCredits: data.allotmentCredits,
      overageCapCredits: data.overageCapCredits ?? '',
      rolloverPercent: String(data.rolloverPercent),
      negotiatedOverageRateMicroCents: data.negotiatedOverageRateMicroCents ?? '',
      thresholdPercents: data.thresholdPercents.join(', '),
    }, { keepDirtyValues: true }); // a refetch must not take away what is being typed
  }, [data, reset]);

  const onSubmit = (values: FormValues) => {
    clearErrors('thresholdPercents');
    const body: UpdateCreditPolicyDTO = {};

    if (canManageThresholds) {
      const parts = values.thresholdPercents
        .split(',')
        .map((s) => s.trim())
        .filter((s) => s !== '');
      const invalid = parts.some((p) => !THRESHOLD_INT_RE.test(p) || Number(p) < 1 || Number(p) > 99);
      if (invalid) {
        setError('thresholdPercents', {
          type: 'range',
          message: t('settings:credits.policy.errorThresholdRange'),
        });
        return;
      }
      body.thresholdPercents = parts.map(Number);
    }

    if (isPlatformAdmin) {
      body.billingMode = values.billingMode;
      body.billingPeriod = values.billingPeriod;
      body.allotmentCredits = values.allotmentCredits;
      body.overageCapCredits = values.overageCapCredits || null;
      body.rolloverPercent = Number(values.rolloverPercent);
      body.negotiatedOverageRateMicroCents = values.negotiatedOverageRateMicroCents || null;
    }

    update.mutate(body, {
      onSuccess: () => reset(values),
      onError: (err: unknown) => {
        pushAlert({ variant: 'error', title: messageFor(err, t) });
      },
    });
  };

  if (isLoading) {
    return (
      <Section title={t('settings:credits.policy.title')}>
        <LoadingState label={t('state.loading')} />
      </Section>
    );
  }

  if (isError && !data) {
    return (
      <Section title={t('settings:credits.policy.title')}>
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
    <Section title={t('settings:credits.policy.title')}>
      <UnsavedWork active={isDirty} />
      <Text className="mb-3">{t('settings:credits.policy.subtitle')}</Text>
      {!isPlatformAdmin && (
        <Text className="mb-3 text-xs text-zinc-500 dark:text-zinc-400">
          {t('settings:credits.policy.platformOnlyHint')}
        </Text>
      )}
      {data && (
        <div className="mb-3">
          <WaitingTermsNotice policy={data} />
        </div>
      )}
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-3">
        <Field>
          <Label htmlFor="thresholdPercents">{t('settings:credits.policy.field.thresholdPercents')}</Label>
          <Input
            id="thresholdPercents"
            type="text"
            disabled={!canManageThresholds}
            invalid={!!errors.thresholdPercents}
            {...register('thresholdPercents')}
          />
          <Text className="text-xs">{t('settings:credits.policy.field.thresholdPercentsHint')}</Text>
          {errors.thresholdPercents && <ErrorMessage>{errors.thresholdPercents.message}</ErrorMessage>}
        </Field>

        <div className="grid grid-cols-2 gap-3">
          <Field>
            <Label htmlFor="billingMode">{t('settings:credits.policy.field.billingMode')}</Label>
            <Select id="billingMode" disabled={!isPlatformAdmin} {...register('billingMode')}>
              <option value={BillingModeENUM.PREPAID}>{t('settings:credits.policy.billingMode.PREPAID')}</option>
              <option value={BillingModeENUM.POSTPAID}>{t('settings:credits.policy.billingMode.POSTPAID')}</option>
            </Select>
          </Field>
          <Field>
            <Label htmlFor="billingPeriod">{t('settings:credits.policy.field.billingPeriod')}</Label>
            <Select id="billingPeriod" disabled={!isPlatformAdmin} {...register('billingPeriod')}>
              <option value={CreditBillingPeriodENUM.MONTHLY}>
                {t('settings:credits.policy.billingPeriod.MONTHLY')}
              </option>
              <option value={CreditBillingPeriodENUM.QUARTERLY}>
                {t('settings:credits.policy.billingPeriod.QUARTERLY')}
              </option>
              <option value={CreditBillingPeriodENUM.ANNUALLY}>
                {t('settings:credits.policy.billingPeriod.ANNUALLY')}
              </option>
            </Select>
          </Field>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <Field>
            <Label htmlFor="allotmentCredits">{t('settings:credits.policy.field.allotmentCredits')}</Label>
            <Input id="allotmentCredits" type="text" disabled={!isPlatformAdmin} {...register('allotmentCredits')} />
          </Field>
          <Field>
            <Label htmlFor="overageCapCredits">{t('settings:credits.policy.field.overageCapCredits')}</Label>
            <Input
              id="overageCapCredits"
              type="text"
              disabled={!isPlatformAdmin}
              {...register('overageCapCredits')}
            />
          </Field>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <Field>
            <Label htmlFor="rolloverPercent">{t('settings:credits.policy.field.rolloverPercent')}</Label>
            <Input
              id="rolloverPercent"
              type="number"
              min={0}
              max={100}
              disabled={!isPlatformAdmin}
              {...register('rolloverPercent')}
            />
          </Field>
          <Field>
            <Label htmlFor="negotiatedOverageRateMicroCents">
              {t('settings:credits.policy.field.negotiatedOverageRateMicroCents')}
            </Label>
            <Input
              id="negotiatedOverageRateMicroCents"
              type="text"
              disabled={!isPlatformAdmin}
              {...register('negotiatedOverageRateMicroCents')}
            />
          </Field>
        </div>

        {canManageThresholds && (
          <div className="flex items-center gap-2">
            <EditsOf query={{ error }}><SaveButton disabled={update.isPending}>{t('settings:credits.policy.save')}</SaveButton></EditsOf>
            {update.isSuccess && (
              <span className="text-xs text-green-600 dark:text-green-400">
                {t('settings:credits.policy.saved')}
              </span>
            )}
          </div>
        )}
      </form>
    </Section>
  );
}
