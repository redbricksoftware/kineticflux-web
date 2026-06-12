import { useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { useOrgBudgetConfigForOrg, useUpdateOrgBudgetConfigForOrg } from '../../api/budget';
import type { UpdateOrgBudgetConfigDTO } from '@kineticflux/shared-dto/token-svc/budgetConfig.dto';
import { messageFor } from '@/lib/httpError';
import { useAlertStore } from '@/stores/alertStore';
import {
  SaveButton,
  Input,
  Field,
  Label,
  ErrorMessage,
  Section,
} from '@/components/ui';
import { Text } from '@/components/ui';

interface FormValues {
  dailyWarningCents: string;
  dailyCutoffCents: string;
  weeklyWarningCents: string;
  weeklyCutoffCents: string;
  monthlyWarningCents: string;
  monthlyCutoffCents: string;
  yearlyWarningCents: string;
  yearlyCutoffCents: string;
}

const PERIODS = ['daily', 'weekly', 'monthly', 'yearly'] as const;
type Period = (typeof PERIODS)[number];

const emptyValues: FormValues = {
  dailyWarningCents: '',
  dailyCutoffCents: '',
  weeklyWarningCents: '',
  weeklyCutoffCents: '',
  monthlyWarningCents: '',
  monthlyCutoffCents: '',
  yearlyWarningCents: '',
  yearlyCutoffCents: '',
};

export interface OrgBudgetSettingsFormProps {
  orgId: string;
}

export function OrgBudgetSettingsForm({ orgId }: OrgBudgetSettingsFormProps) {
  const { t } = useTranslation(['settings']);
  const { data, isLoading } = useOrgBudgetConfigForOrg(orgId);
  const update = useUpdateOrgBudgetConfigForOrg(orgId);
  const pushAlert = useAlertStore((s) => s.push);

  const {
    register,
    handleSubmit,
    reset,
    setError,
    clearErrors,
    formState: { errors },
  } = useForm<FormValues>({ defaultValues: emptyValues });

  const yearlyValidate = (v: string | undefined) =>
    (v !== '' && v != null) || t('settings:usage.budget.form.errorYearlyRequired');

  useEffect(() => {
    if (data == null) {
      reset(emptyValues);
      return;
    }
    reset({
      dailyWarningCents: data.dailyWarningCents ?? '',
      dailyCutoffCents: data.dailyCutoffCents ?? '',
      weeklyWarningCents: data.weeklyWarningCents ?? '',
      weeklyCutoffCents: data.weeklyCutoffCents ?? '',
      monthlyWarningCents: data.monthlyWarningCents ?? '',
      monthlyCutoffCents: data.monthlyCutoffCents ?? '',
      yearlyWarningCents: data.yearlyWarningCents ?? '',
      yearlyCutoffCents: data.yearlyCutoffCents ?? '',
    });
  }, [data, reset]);

  const INTEGER_CENTS_RE = /^\d+$/;

  const onSubmit = (values: FormValues) => {
    // Reset any setError-driven validation messages from prior submits
    for (const p of PERIODS) {
      clearErrors([`${p}WarningCents` as keyof FormValues, `${p}CutoffCents` as keyof FormValues]);
    }

    let invalid = false;
    for (const p of PERIODS) {
      const wKey = `${p}WarningCents` as keyof FormValues;
      const cKey = `${p}CutoffCents` as keyof FormValues;
      const w = values[wKey];
      const c = values[cKey];
      const wPresent = w !== '' && w != null;
      const cPresent = c !== '' && c != null;

      // web-34-F1: browser number inputs can yield decimals/exponents (e.g. '1.5',
      // '1e3'). The shared-dto UpdateOrgBudgetConfigDTO requires @Matches(/^\d+$/)
      // (digits only). Validate client-side to surface a field-level error before
      // the network call so the user gets clear guidance instead of an opaque 400.
      if (wPresent && !INTEGER_CENTS_RE.test(w!)) {
        setError(wKey, { type: 'integer', message: t('settings:usage.budget.form.errorNotInteger') });
        invalid = true;
      }
      if (cPresent && !INTEGER_CENTS_RE.test(c!)) {
        setError(cKey, { type: 'integer', message: t('settings:usage.budget.form.errorNotInteger') });
        invalid = true;
      }

      if (wPresent !== cPresent) {
        const field = wPresent ? cKey : wKey;
        setError(field, {
          type: 'pair',
          message: t('settings:usage.budget.form.errorPairRequired'),
        });
        invalid = true;
        continue;
      }
      if (wPresent && cPresent && Number(w) > Number(c)) {
        setError(wKey, {
          type: 'order',
          message: t('settings:usage.budget.form.errorWarningGtCutoff'),
        });
        invalid = true;
      }
    }
    if (invalid) return;

    const body = {
      dailyWarningCents: values.dailyWarningCents || null,
      dailyCutoffCents: values.dailyCutoffCents || null,
      weeklyWarningCents: values.weeklyWarningCents || null,
      weeklyCutoffCents: values.weeklyCutoffCents || null,
      monthlyWarningCents: values.monthlyWarningCents || null,
      monthlyCutoffCents: values.monthlyCutoffCents || null,
      yearlyWarningCents: values.yearlyWarningCents,
      yearlyCutoffCents: values.yearlyCutoffCents,
    } as UpdateOrgBudgetConfigDTO;
    update.mutate(body, {
      onError: (err: unknown) => {
        pushAlert({ variant: 'error', title: messageFor(err, t) });
      },
    });
  };

  if (isLoading) {
    return (
      <section className="rounded border border-zinc-200 dark:border-zinc-700 p-4">
        <div className="h-5 w-24 animate-pulse rounded bg-zinc-200 dark:bg-zinc-700" />
        <div className="mt-1 h-4 w-64 animate-pulse rounded bg-zinc-200 dark:bg-zinc-700" />
        <div className="mt-3 space-y-3">
          {[0, 1, 2, 3].map((i) => (
            <div key={`skeleton-${i}`} className="grid grid-cols-2 gap-3">
              <div className="h-12 animate-pulse rounded bg-zinc-200 dark:bg-zinc-700" />
              <div className="h-12 animate-pulse rounded bg-zinc-200 dark:bg-zinc-700" />
            </div>
          ))}
        </div>
      </section>
    );
  }

  return (
    <Section title={t('settings:usage.budget.form.title')}>
      <Text className="mb-3">{t('settings:usage.budget.form.subtitle')}</Text>
      <form onSubmit={handleSubmit(onSubmit)} className="mt-3 space-y-3">
        {PERIODS.map((p: Period) => (
          <div key={p} className="grid grid-cols-2 gap-3">
            <Field>
              <Label htmlFor={`${p}-warning`} className="text-xs">
                {t(`settings:usage.budget.form.${p}`)} —{' '}
                {t('settings:usage.budget.form.warningLabel')}
              </Label>
              <Input
                id={`${p}-warning`}
                type="number"
                min={0}
                aria-label={`${t(`settings:usage.budget.form.${p}`)} ${t('settings:usage.budget.form.warningLabel')}`}
                invalid={!!errors[`${p}WarningCents` as keyof FormValues]}
                {...register(`${p}WarningCents` as keyof FormValues, p === 'yearly' ? { validate: yearlyValidate } : undefined)}
              />
              {errors[`${p}WarningCents` as keyof FormValues] && (
                <ErrorMessage>
                  {
                    (
                      errors[`${p}WarningCents` as keyof FormValues] as {
                        message?: string;
                      }
                    )?.message
                  }
                </ErrorMessage>
              )}
            </Field>
            <Field>
              <Label htmlFor={`${p}-cutoff`} className="text-xs">
                {t(`settings:usage.budget.form.${p}`)} —{' '}
                {t('settings:usage.budget.form.cutoffLabel')}
              </Label>
              <Input
                id={`${p}-cutoff`}
                type="number"
                min={0}
                aria-label={`${t(`settings:usage.budget.form.${p}`)} ${t('settings:usage.budget.form.cutoffLabel')}`}
                invalid={!!errors[`${p}CutoffCents` as keyof FormValues]}
                {...register(`${p}CutoffCents` as keyof FormValues, p === 'yearly' ? { validate: yearlyValidate } : undefined)}
              />
              {errors[`${p}CutoffCents` as keyof FormValues] && (
                <ErrorMessage>
                  {
                    (
                      errors[`${p}CutoffCents` as keyof FormValues] as {
                        message?: string;
                      }
                    )?.message
                  }
                </ErrorMessage>
              )}
            </Field>
          </div>
        ))}
        <Text className="text-xs">
          {t('settings:usage.budget.form.centsHint')}
        </Text>
        <div className="flex items-center gap-2">
          <SaveButton disabled={update.isPending}>
            {t('settings:usage.budget.form.save')}
          </SaveButton>
          {update.isSuccess && (
            <span className="text-xs text-green-600 dark:text-green-400">
              {t('settings:usage.budget.form.saved')}
            </span>
          )}
        </div>
      </form>
    </Section>
  );
}
