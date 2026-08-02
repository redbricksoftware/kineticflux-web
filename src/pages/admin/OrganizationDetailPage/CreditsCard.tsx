import { useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { PermissionENUM } from '@kineticflux/shared-dto/enums/index';
import { BillingModeENUM } from '@kineticflux/shared-dto/enums/billingMode.enum';
import { CreditBillingPeriodENUM } from '@kineticflux/shared-dto/enums/creditBillingPeriod.enum';
import { CreditCapWindowENUM } from '@kineticflux/shared-dto/enums/creditCapWindow.enum';
import { TokenBudgetBlockerENUM } from '@kineticflux/shared-dto/enums/tokenBudgetBlocker.enum';
import type { UpdateCreditPolicyDTO } from '@kineticflux/shared-dto/token-svc/creditPolicy.dto';
import { useAuthStore } from '@/auth/authStore';
import { useCreditBalance } from '@/api/credits/useCreditBalance';
import { useCreditPolicy } from '@/api/credits/useCreditPolicy';
import { useAdminUpdateCreditPolicy, useIssueCreditGrant } from '@/api/credits/useOrgCreditAdmin';
import { messageFor } from '@/lib/httpError';
import { useAlertStore } from '@/stores/alertStore';
import {
  StatusBadge,
  Text,
  LoadingState,
  ErrorState,
  SecondaryButton,
  PrimaryButton,
  SaveButton,
  FormDialog,
  Field,
  Label,
  Input,
  Select,
  Textarea,
  ErrorMessage,
} from '@/components/ui';

export interface CreditsCardProps {
  orgId: string;
}

/** Whole-credit bigint string -> locale-formatted integer. Mirrors
 * `CreditMeter.tsx`'s file-private `formatCredits` — kept local here rather
 * than extracted to a shared util, since this is the only other call site. */
function formatCredits(value: string, locale: string): string {
  return new Intl.NumberFormat(locale).format(BigInt(value));
}

const SIGNED_INT_RE = /^-?\d+$/;
const UNSIGNED_INT_RE = /^\d+$/;
const THRESHOLD_INT_RE = /^\d+$/;

interface PolicyFormValues {
  billingMode: BillingModeENUM;
  billingPeriod: CreditBillingPeriodENUM;
  allotmentCredits: string;
  overageCapCredits: string;
  rolloverPercent: string;
  negotiatedOverageRateMicroCents: string;
  thresholdPercents: string;
  dailyCutoffCredits: string;
  weeklyCutoffCredits: string;
  dailyWarningCredits: string;
  weeklyWarningCredits: string;
}

interface GrantFormValues {
  amountCredits: string;
  reason: string;
}

const emptyPolicyValues: PolicyFormValues = {
  billingMode: BillingModeENUM.PREPAID,
  billingPeriod: CreditBillingPeriodENUM.MONTHLY,
  allotmentCredits: '',
  overageCapCredits: '',
  rolloverPercent: '0',
  negotiatedOverageRateMicroCents: '',
  thresholdPercents: '',
  dailyCutoffCredits: '',
  weeklyCutoffCredits: '',
  dailyWarningCredits: '',
  weeklyWarningCredits: '',
};

const emptyGrantValues: GrantFormValues = { amountCredits: '', reason: '' };

const BOUND_WINDOW_KEY: Record<CreditCapWindowENUM, string> = {
  [CreditCapWindowENUM.DAY]: 'orgDetail.credits.status.boundWindow.DAY',
  [CreditCapWindowENUM.WEEK]: 'orgDetail.credits.status.boundWindow.WEEK',
  [CreditCapWindowENUM.PERIOD]: 'orgDetail.credits.status.boundWindow.PERIOD',
};

export function CreditsCard({ orgId }: CreditsCardProps) {
  const { t, i18n } = useTranslation('admin');
  const locale = i18n.language || 'en';
  const pushAlert = useAlertStore((s) => s.push);

  // Platform-level grant only (organizationId === null): mirrors AssistCard's
  // gate — this whole card is a PLATFORM_ADMIN surface, both for the
  // read-only summary and the two write actions.
  const canView = useAuthStore((s) => s.hasPermission(null, PermissionENUM.PLATFORM_ADMIN));

  const balance = useCreditBalance(canView ? orgId : undefined);
  const policy = useCreditPolicy(canView ? orgId : undefined);
  const updatePolicy = useAdminUpdateCreditPolicy(orgId);
  const issueGrant = useIssueCreditGrant(orgId);

  const [termsOpen, setTermsOpen] = useState(false);
  const [grantOpen, setGrantOpen] = useState(false);
  // One idempotency key per open-dialog "session" — generated when the dialog
  // opens and reused for every submit attempt in that session (including a
  // double-click firing two submits, or a retry after a server error), so
  // svc's ON CONFLICT DO NOTHING replay returns the original grant instead of
  // creating a second one. Plain state (not a ref) — the value is read inside
  // a submit handler, not during render.
  const [grantIdempotencyKey, setGrantIdempotencyKey] = useState('');

  const policyForm = useForm<PolicyFormValues>({ defaultValues: emptyPolicyValues });
  const grantForm = useForm<GrantFormValues>({ defaultValues: emptyGrantValues });
  const amountValue = useWatch({ control: grantForm.control, name: 'amountCredits' });
  const isClawback = typeof amountValue === 'string' && amountValue.trim().startsWith('-');

  if (!canView) return null;

  function openTermsDialog() {
    if (policy.data) {
      policyForm.reset({
        billingMode: policy.data.billingMode,
        billingPeriod: policy.data.billingPeriod,
        allotmentCredits: policy.data.allotmentCredits,
        overageCapCredits: policy.data.overageCapCredits ?? '',
        rolloverPercent: String(policy.data.rolloverPercent),
        negotiatedOverageRateMicroCents: policy.data.negotiatedOverageRateMicroCents ?? '',
        thresholdPercents: policy.data.thresholdPercents.join(', '),
        dailyCutoffCredits: policy.data.dailyCutoffCredits ?? '',
        weeklyCutoffCredits: policy.data.weeklyCutoffCredits ?? '',
        dailyWarningCredits: policy.data.dailyWarningCredits ?? '',
        weeklyWarningCredits: policy.data.weeklyWarningCredits ?? '',
      });
    }
    setTermsOpen(true);
  }

  function openGrantDialog() {
    setGrantIdempotencyKey(crypto.randomUUID());
    grantForm.reset(emptyGrantValues);
    setGrantOpen(true);
  }

  const onSubmitTerms = policyForm.handleSubmit((values) => {
    const body: UpdateCreditPolicyDTO = {
      billingMode: values.billingMode,
      billingPeriod: values.billingPeriod,
      allotmentCredits: values.allotmentCredits,
      overageCapCredits: values.overageCapCredits || null,
      rolloverPercent: Number(values.rolloverPercent),
      negotiatedOverageRateMicroCents: values.negotiatedOverageRateMicroCents || null,
      thresholdPercents: values.thresholdPercents
        .split(',')
        .map((s) => s.trim())
        .filter((s) => s !== '')
        .map(Number),
      dailyCutoffCredits: values.dailyCutoffCredits || null,
      weeklyCutoffCredits: values.weeklyCutoffCredits || null,
      dailyWarningCredits: values.dailyWarningCredits || null,
      weeklyWarningCredits: values.weeklyWarningCredits || null,
    };
    updatePolicy.mutate(body, {
      onSuccess: () => {
        pushAlert({ variant: 'success', title: t('orgDetail.credits.terms.saved') });
        setTermsOpen(false);
      },
      onError: (err: unknown) => {
        pushAlert({ variant: 'error', title: messageFor(err, t) });
      },
    });
  });

  const onSubmitGrant = grantForm.handleSubmit((values) => {
    issueGrant.mutate(
      { amountCredits: values.amountCredits, reason: values.reason, idempotencyKey: grantIdempotencyKey },
      {
        onSuccess: () => {
          pushAlert({ variant: 'success', title: t('orgDetail.credits.grant.saved') });
          setGrantOpen(false);
        },
        onError: (err: unknown) => {
          pushAlert({ variant: 'error', title: messageFor(err, t) });
        },
      },
    );
  });

  const isLoading = balance.isLoading || policy.isLoading;
  const isError = balance.isError || policy.isError;

  return (
    <div className="rounded-lg border border-border bg-bg shadow-sm" data-testid="credits-card">
      <div className="p-6">
        <h3 className="text-lg font-semibold leading-none tracking-tight">
          {t('orgDetail.credits.title')}
        </h3>
        <p className="mt-1 text-sm text-muted-fg">{t('orgDetail.credits.description')}</p>
      </div>
      <div className="space-y-4 p-6 pt-0">
        {isLoading && <LoadingState label={t('orgDetail.credits.loading')} />}
        {isError && (
          <ErrorState
            title={t('orgDetail.credits.loadError')}
            action={
              <SecondaryButton
                type="button"
                onClick={() => {
                  void balance.refetch();
                  void policy.refetch();
                }}
              >
                {t('orgDetail.credits.retry')}
              </SecondaryButton>
            }
          />
        )}

        {!isLoading && !isError && balance.data && !balance.data.configured && (
          <Text data-testid="credits-unconfigured">{t('orgDetail.credits.notConfigured')}</Text>
        )}

        {!isLoading && !isError && balance.data?.configured && (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge intent={balance.data.canProceed ? 'success' : 'danger'}>
                {balance.data.canProceed
                  ? t('orgDetail.credits.status.active')
                  : t('orgDetail.credits.status.blocked')}
              </StatusBadge>
              {!balance.data.canProceed &&
                balance.data.blockedBy === TokenBudgetBlockerENUM.CREDITS &&
                balance.data.boundWindow && (
                  <span className="text-xs text-muted-fg" data-testid="credits-bound-window">
                    {t(BOUND_WINDOW_KEY[balance.data.boundWindow])}
                  </span>
                )}
            </div>

            <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm sm:grid-cols-3">
              <dt className="text-muted-fg">{t('orgDetail.credits.field.granted')}</dt>
              <dd className="col-span-1 sm:col-span-2">{formatCredits(balance.data.grantedCredits, locale)}</dd>
              <dt className="text-muted-fg">{t('orgDetail.credits.field.spent')}</dt>
              <dd className="col-span-1 sm:col-span-2">{formatCredits(balance.data.spentCredits, locale)}</dd>
              <dt className="text-muted-fg">{t('orgDetail.credits.field.remaining')}</dt>
              <dd className="col-span-1 sm:col-span-2">{formatCredits(balance.data.remainingCredits, locale)}</dd>
              <dt className="text-muted-fg">{t('orgDetail.credits.field.effectiveLimit')}</dt>
              <dd className="col-span-1 sm:col-span-2">{formatCredits(balance.data.effectiveLimitCredits, locale)}</dd>
            </dl>

            {policy.data && (
              <dl className="grid grid-cols-2 gap-x-4 gap-y-1 border-t border-border pt-3 text-sm sm:grid-cols-3">
                <dt className="text-muted-fg">{t('orgDetail.credits.field.billingMode')}</dt>
                <dd className="col-span-1 sm:col-span-2">
                  {t(`orgDetail.credits.billingMode.${policy.data.billingMode}`)}
                </dd>
                <dt className="text-muted-fg">{t('orgDetail.credits.field.billingPeriod')}</dt>
                <dd className="col-span-1 sm:col-span-2">
                  {t(`orgDetail.credits.billingPeriod.${policy.data.billingPeriod}`)}
                </dd>
                <dt className="text-muted-fg">{t('orgDetail.credits.field.overageCapCredits')}</dt>
                <dd className="col-span-1 sm:col-span-2">
                  {policy.data.overageCapCredits != null
                    ? formatCredits(policy.data.overageCapCredits, locale)
                    : t('orgDetail.credits.none')}
                </dd>
                <dt className="text-muted-fg">{t('orgDetail.credits.field.dailyCutoffCredits')}</dt>
                <dd className="col-span-1 sm:col-span-2">
                  {policy.data.dailyCutoffCredits != null
                    ? formatCredits(policy.data.dailyCutoffCredits, locale)
                    : t('orgDetail.credits.none')}
                </dd>
                <dt className="text-muted-fg">{t('orgDetail.credits.field.weeklyCutoffCredits')}</dt>
                <dd className="col-span-1 sm:col-span-2">
                  {policy.data.weeklyCutoffCredits != null
                    ? formatCredits(policy.data.weeklyCutoffCredits, locale)
                    : t('orgDetail.credits.none')}
                </dd>
              </dl>
            )}
          </>
        )}

        {/* Both states can act — an unconfigured org can be bootstrapped onto
            a credit plan (setTerms) or handed a grant that alone flips
            `configured: true` via the live-grant ledger (see C5). */}
        {!isLoading && !isError && balance.data && (
          <div className="flex flex-wrap items-center gap-2 pt-2">
            <SecondaryButton type="button" onClick={openTermsDialog}>
              {t('orgDetail.credits.actions.setTerms')}
            </SecondaryButton>
            <PrimaryButton type="button" onClick={openGrantDialog}>
              {t('orgDetail.credits.actions.issueGrant')}
            </PrimaryButton>
          </div>
        )}
      </div>

      <FormDialog
        open={termsOpen}
        onClose={() => setTermsOpen(false)}
        title={t('orgDetail.credits.terms.title')}
        description={t('orgDetail.credits.terms.description')}
        footer={
          <>
            <SecondaryButton type="button" onClick={() => setTermsOpen(false)}>
              {t('orgDetail.credits.terms.cancel')}
            </SecondaryButton>
            <SaveButton type="button" onClick={() => void onSubmitTerms()} disabled={updatePolicy.isPending}>
              {t('orgDetail.credits.terms.save')}
            </SaveButton>
          </>
        }
      >
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <Field>
              <Label htmlFor="terms-billingMode">{t('orgDetail.credits.field.billingMode')}</Label>
              <Select id="terms-billingMode" {...policyForm.register('billingMode')}>
                <option value={BillingModeENUM.PREPAID}>
                  {t('orgDetail.credits.billingMode.PREPAID')}
                </option>
                <option value={BillingModeENUM.POSTPAID}>
                  {t('orgDetail.credits.billingMode.POSTPAID')}
                </option>
              </Select>
            </Field>
            <Field>
              <Label htmlFor="terms-billingPeriod">{t('orgDetail.credits.field.billingPeriod')}</Label>
              <Select id="terms-billingPeriod" {...policyForm.register('billingPeriod')}>
                <option value={CreditBillingPeriodENUM.MONTHLY}>
                  {t('orgDetail.credits.billingPeriod.MONTHLY')}
                </option>
                <option value={CreditBillingPeriodENUM.QUARTERLY}>
                  {t('orgDetail.credits.billingPeriod.QUARTERLY')}
                </option>
                <option value={CreditBillingPeriodENUM.ANNUALLY}>
                  {t('orgDetail.credits.billingPeriod.ANNUALLY')}
                </option>
              </Select>
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field>
              <Label htmlFor="terms-allotmentCredits">{t('orgDetail.credits.field.allotmentCredits')}</Label>
              <Input
                id="terms-allotmentCredits"
                type="text"
                invalid={!!policyForm.formState.errors.allotmentCredits}
                {...policyForm.register('allotmentCredits', {
                  required: true,
                  pattern: UNSIGNED_INT_RE,
                })}
              />
            </Field>
            <Field>
              <Label htmlFor="terms-overageCapCredits">{t('orgDetail.credits.field.overageCapCredits')}</Label>
              <Input id="terms-overageCapCredits" type="text" {...policyForm.register('overageCapCredits')} />
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field>
              <Label htmlFor="terms-rolloverPercent">{t('orgDetail.credits.field.rolloverPercent')}</Label>
              <Input
                id="terms-rolloverPercent"
                type="number"
                min={0}
                max={100}
                {...policyForm.register('rolloverPercent')}
              />
            </Field>
            <Field>
              <Label htmlFor="terms-negotiatedOverageRateMicroCents">
                {t('orgDetail.credits.field.negotiatedOverageRateMicroCents')}
              </Label>
              <Input
                id="terms-negotiatedOverageRateMicroCents"
                type="text"
                {...policyForm.register('negotiatedOverageRateMicroCents')}
              />
            </Field>
          </div>
          <Field>
            <Label htmlFor="terms-thresholdPercents">{t('orgDetail.credits.field.thresholdPercents')}</Label>
            <Input
              id="terms-thresholdPercents"
              type="text"
              invalid={!!policyForm.formState.errors.thresholdPercents}
              {...policyForm.register('thresholdPercents', {
                validate: (v) =>
                  v
                    .split(',')
                    .map((s) => s.trim())
                    .filter((s) => s !== '')
                    .every((p) => THRESHOLD_INT_RE.test(p) && Number(p) >= 1 && Number(p) <= 99),
              })}
            />
            {policyForm.formState.errors.thresholdPercents && (
              <ErrorMessage>{t('orgDetail.credits.terms.errorThresholdRange')}</ErrorMessage>
            )}
          </Field>
          <p className="pt-1 text-xs font-medium text-muted-fg">{t('orgDetail.credits.terms.velocityHeading')}</p>
          <div className="grid grid-cols-2 gap-3">
            <Field>
              <Label htmlFor="terms-dailyCutoffCredits">{t('orgDetail.credits.field.dailyCutoffCredits')}</Label>
              <Input id="terms-dailyCutoffCredits" type="text" {...policyForm.register('dailyCutoffCredits')} />
            </Field>
            <Field>
              <Label htmlFor="terms-weeklyCutoffCredits">{t('orgDetail.credits.field.weeklyCutoffCredits')}</Label>
              <Input id="terms-weeklyCutoffCredits" type="text" {...policyForm.register('weeklyCutoffCredits')} />
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field>
              <Label htmlFor="terms-dailyWarningCredits">{t('orgDetail.credits.field.dailyWarningCredits')}</Label>
              <Input id="terms-dailyWarningCredits" type="text" {...policyForm.register('dailyWarningCredits')} />
            </Field>
            <Field>
              <Label htmlFor="terms-weeklyWarningCredits">{t('orgDetail.credits.field.weeklyWarningCredits')}</Label>
              <Input id="terms-weeklyWarningCredits" type="text" {...policyForm.register('weeklyWarningCredits')} />
            </Field>
          </div>
        </div>
      </FormDialog>

      <FormDialog
        open={grantOpen}
        onClose={() => setGrantOpen(false)}
        title={t('orgDetail.credits.grant.title')}
        description={t('orgDetail.credits.grant.description')}
        footer={
          <>
            <SecondaryButton type="button" onClick={() => setGrantOpen(false)}>
              {t('orgDetail.credits.grant.cancel')}
            </SecondaryButton>
            <SaveButton type="button" onClick={() => void onSubmitGrant()} disabled={issueGrant.isPending}>
              {t('orgDetail.credits.grant.submit')}
            </SaveButton>
          </>
        }
      >
        <div className="space-y-3">
          <Field>
            <Label htmlFor="grant-amountCredits">{t('orgDetail.credits.grant.field.amount')}</Label>
            <Input
              id="grant-amountCredits"
              type="text"
              invalid={!!grantForm.formState.errors.amountCredits}
              {...grantForm.register('amountCredits', { required: true, pattern: SIGNED_INT_RE })}
            />
            <Text className="text-xs">{t('orgDetail.credits.grant.field.amountHint')}</Text>
            {isClawback && (
              <Text data-testid="credits-clawback-hint" className="text-xs font-medium text-amber-600 dark:text-amber-400">
                {t('orgDetail.credits.grant.field.clawbackHint')}
              </Text>
            )}
            {grantForm.formState.errors.amountCredits && (
              <ErrorMessage>{t('orgDetail.credits.grant.errorAmountInvalid')}</ErrorMessage>
            )}
          </Field>
          <Field>
            <Label htmlFor="grant-reason">{t('orgDetail.credits.grant.field.reason')}</Label>
            <Textarea
              id="grant-reason"
              invalid={!!grantForm.formState.errors.reason}
              {...grantForm.register('reason', { required: true })}
            />
            {grantForm.formState.errors.reason && (
              <ErrorMessage>{t('orgDetail.credits.grant.errorReasonRequired')}</ErrorMessage>
            )}
          </Field>
        </div>
      </FormDialog>
    </div>
  );
}
