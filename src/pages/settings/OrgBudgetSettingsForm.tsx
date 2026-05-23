import { useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { useOrgBudgetConfigForOrg, useUpdateOrgBudgetConfigForOrg } from '../../api/budget';
import type { UpdateOrgBudgetConfigDTO } from '@kineticflux/shared-dto/dist/token-svc/budgetConfig.dto';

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
    update.mutate(body);
  };

  if (isLoading) {
    return (
      <section className="rounded border border-border p-4">
        <div className="h-5 w-24 animate-pulse rounded bg-muted" />
        <div className="mt-1 h-4 w-64 animate-pulse rounded bg-muted" />
        <div className="mt-3 space-y-3">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="grid grid-cols-2 gap-3">
              <div className="h-12 animate-pulse rounded bg-muted" />
              <div className="h-12 animate-pulse rounded bg-muted" />
            </div>
          ))}
        </div>
      </section>
    );
  }

  return (
    <section className="rounded border border-border p-4">
      <h3 className="text-base font-semibold">{t('settings:usage.budget.form.title')}</h3>
      <p className="mt-1 text-sm text-muted-foreground">
        {t('settings:usage.budget.form.subtitle')}
      </p>
      <form onSubmit={handleSubmit(onSubmit)} className="mt-3 space-y-3">
        {PERIODS.map((p: Period) => (
          <div key={p} className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor={`${p}-warning`} className="text-xs">
                {t(`settings:usage.budget.form.${p}`)} —{' '}
                {t('settings:usage.budget.form.warningLabel')}
              </label>
              <input
                id={`${p}-warning`}
                type="number"
                min={0}
                aria-label={`${t(`settings:usage.budget.form.${p}`)} ${t('settings:usage.budget.form.warningLabel')}`}
                {...register(`${p}WarningCents` as keyof FormValues, p === 'yearly' ? { validate: yearlyValidate } : undefined)}
                className="w-full rounded border px-2 py-1 text-sm"
              />
              {errors[`${p}WarningCents` as keyof FormValues] && (
                <p className="text-xs text-red-500">
                  {
                    (
                      errors[`${p}WarningCents` as keyof FormValues] as {
                        message?: string;
                      }
                    )?.message
                  }
                </p>
              )}
            </div>
            <div>
              <label htmlFor={`${p}-cutoff`} className="text-xs">
                {t(`settings:usage.budget.form.${p}`)} —{' '}
                {t('settings:usage.budget.form.cutoffLabel')}
              </label>
              <input
                id={`${p}-cutoff`}
                type="number"
                min={0}
                aria-label={`${t(`settings:usage.budget.form.${p}`)} ${t('settings:usage.budget.form.cutoffLabel')}`}
                {...register(`${p}CutoffCents` as keyof FormValues, p === 'yearly' ? { validate: yearlyValidate } : undefined)}
                className="w-full rounded border px-2 py-1 text-sm"
              />
              {errors[`${p}CutoffCents` as keyof FormValues] && (
                <p className="text-xs text-red-500">
                  {
                    (
                      errors[`${p}CutoffCents` as keyof FormValues] as {
                        message?: string;
                      }
                    )?.message
                  }
                </p>
              )}
            </div>
          </div>
        ))}
        <p className="text-xs text-muted-foreground">
          {t('settings:usage.budget.form.centsHint')}
        </p>
        <div className="flex items-center gap-2">
          <button
            type="submit"
            disabled={update.isPending}
            className="rounded bg-primary px-3 py-1 text-sm text-primary-foreground disabled:opacity-50"
          >
            {t('settings:usage.budget.form.save')}
          </button>
          {update.isSuccess && (
            <span className="text-xs text-green-600">
              {t('settings:usage.budget.form.saved')}
            </span>
          )}
        </div>
      </form>
    </section>
  );
}
