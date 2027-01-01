import { useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { PermissionENUM } from '@kineticflux/shared-dto/enums/index';
import { BillingModeENUM } from '@redbricksoftware/token-svc-sdk/types';
import { CreditBillingPeriodENUM } from '@redbricksoftware/token-svc-sdk/types';
import { CreditCapWindowENUM } from '@redbricksoftware/token-svc-sdk/types';
import { TokenBudgetBlockerENUM } from '@redbricksoftware/token-svc-sdk/types';
import type { UpdateCreditPolicyDTO } from '@redbricksoftware/token-svc-sdk/types';
import { useAuthStore } from '@/auth/authStore';
import { useCreditBalance } from '@/api/credits/useCreditBalance';
import { useCreditPolicy } from '@/api/credits/useCreditPolicy';
import { useAdminUpdateCreditPolicy, useIssueCreditGrant } from '@/api/credits/useOrgCreditAdmin';
import { WaitingTermsNotice } from '@/components/WaitingTermsNotice';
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
  RefreshFailed,
} from '@/components/ui';

import { EndEnterprisePlan } from './EndEnterprisePlan';

export interface CreditsCardProps {
  orgId: string;
}

const SIGNED_INT_RE = /^-?\d+$/;
const UNSIGNED_INT_RE = /^\d+$/;
const THRESHOLD_INT_RE = /^\d+$/;

/** Whole-credit bigint string -> locale-formatted integer. Mirrors
 * `CreditMeter.tsx`'s file-private `formatCredits` — kept local here rather
 * than extracted to a shared util, since this is the only other call site.
 *
 * Seven server-supplied fields flow through here, and `BigInt()` THROWS on
 * anything that isn't an integer literal. An uncaught throw during render
 * takes the whole org-detail page down, so a token-svc value that ever drifts
 * off the integer-string contract ('12.5', '1e3', a coerced null) is shown
 * verbatim instead: the drift stays visible to the admin rather than being
 * silently coerced to a plausible-looking number. `String()` is defensive
 * against a non-string arriving despite the DTO type. */
function formatCredits(value: string, locale: string): string {
  const raw = String(value);
  if (SIGNED_INT_RE.test(raw)) return new Intl.NumberFormat(locale).format(BigInt(raw));
  return raw.trim() === '' ? '—' : raw;
}

/**
 * A nullable bigint-string terms field on the wire: blank (or whitespace-only)
 * means CLEAR, anything else is sent trimmed. The previous `value || null`
 * passed a whitespace-only entry straight through, which `@IsNumberString`
 * then rejected with a 400 the admin could not act on.
 */
function trimmedOrNull(value: string): string | null {
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed;
}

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

  // Client-side mirrors of the `UpdateCreditPolicyDTO` constraints. Without
  // them every malformed entry round-tripped to a Nest ValidationPipe 400 that
  // named the field only inside its array-form `message`, leaving the admin
  // with a generic toast and no idea which of the ten inputs was wrong.
  const requiredMessage = t('orgDetail.credits.terms.errorRequired');
  const notIntegerMessage = t('orgDetail.credits.terms.errorNotInteger');
  const rolloverRangeMessage = t('orgDetail.credits.terms.errorRolloverRange');

  /** Nullable bigint-string field: blank clears it, anything else is digits-only
   * (`@IsNumberString({ no_symbols: true })` — no sign, decimal point or exponent). */
  const optionalCreditsRules = {
    validate: (value: string) =>
      value.trim() === '' || UNSIGNED_INT_RE.test(value.trim()) || notIntegerMessage,
  };

  const allotmentRules = {
    required: requiredMessage,
    validate: (value: string) => UNSIGNED_INT_RE.test(value.trim()) || notIntegerMessage,
  };

  // `@IsInt() @Min(0) @Max(100)`. A number input yields '1.5'/'1e3' quite
  // happily, so the integer shape is checked before the range.
  const rolloverRules = {
    required: requiredMessage,
    validate: (value: string) => {
      const trimmed = value.trim();
      if (!UNSIGNED_INT_RE.test(trimmed)) return rolloverRangeMessage;
      return Number(trimmed) <= 100 || rolloverRangeMessage;
    },
  };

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
      allotmentCredits: values.allotmentCredits.trim(),
      overageCapCredits: trimmedOrNull(values.overageCapCredits),
      rolloverPercent: Number(values.rolloverPercent),
      negotiatedOverageRateMicroCents: trimmedOrNull(values.negotiatedOverageRateMicroCents),
      thresholdPercents: values.thresholdPercents
        .split(',')
        .map((s) => s.trim())
        .filter((s) => s !== '')
        .map(Number),
      dailyCutoffCredits: trimmedOrNull(values.dailyCutoffCredits),
      weeklyCutoffCredits: trimmedOrNull(values.weeklyCutoffCredits),
      dailyWarningCredits: trimmedOrNull(values.dailyWarningCredits),
      weeklyWarningCredits: trimmedOrNull(values.weeklyWarningCredits),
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
        onSuccess: (grant) => {
          // An earlier attempt with this key that seemed to fail did get through, with another
          // amount: svc answers with that grant and issues none (web-033-04).
          if (BigInt(grant.amountCredits) !== BigInt(values.amountCredits)) {
            setGrantIdempotencyKey(crypto.randomUUID());
            pushAlert({
              variant: 'warning',
              title: t('orgDetail.credits.grant.earlierRecorded', {
                recorded: formatCredits(grant.amountCredits, locale),
                requested: formatCredits(values.amountCredits, locale),
              }),
            });
            return;
          }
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
  // Without the terms the forms below would start from none.
  const isError = (balance.isError && !balance.data) || (policy.isError && !policy.data);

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

        {!isError && <RefreshFailed query={balance.isError ? balance : policy} />}
        {!isLoading && !isError && balance.data && !balance.data.configured && (() => {
          const rawSpent = BigInt(balance.data.spentCredits ?? '0');
          const spentBig = rawSpent > 0n ? rawSpent : 0n;
          return (
            <Text data-testid="credits-unconfigured">
              {spentBig > 0n
                ? t('orgDetail.credits.notConfiguredUsed', { count: formatCredits(spentBig.toString(), locale) })
                : t('orgDetail.credits.notConfigured')}
            </Text>
          );
        })()}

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
              <dd className="col-span-1 sm:col-span-2">
                {/* Postpaid without a cap: this is where overage begins, not a limit (D30). */}
                {balance.data.billingMode === BillingModeENUM.POSTPAID && balance.data.overageCapCredits === null
                  ? t('orgDetail.credits.noOverageCap', { count: formatCredits(balance.data.effectiveLimitCredits, locale) })
                  : formatCredits(balance.data.effectiveLimitCredits, locale)}
              </dd>
            </dl>

            {policy.data && <WaitingTermsNotice policy={policy.data} />}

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
            <EndEnterprisePlan orgId={orgId} />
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
                {...policyForm.register('allotmentCredits', allotmentRules)}
              />
              {policyForm.formState.errors.allotmentCredits && (
                <ErrorMessage>{policyForm.formState.errors.allotmentCredits.message}</ErrorMessage>
              )}
            </Field>
            <Field>
              <Label htmlFor="terms-overageCapCredits">{t('orgDetail.credits.field.overageCapCredits')}</Label>
              <Input
                id="terms-overageCapCredits"
                type="text"
                invalid={!!policyForm.formState.errors.overageCapCredits}
                {...policyForm.register('overageCapCredits', optionalCreditsRules)}
              />
              {policyForm.formState.errors.overageCapCredits && (
                <ErrorMessage>{policyForm.formState.errors.overageCapCredits.message}</ErrorMessage>
              )}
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
                invalid={!!policyForm.formState.errors.rolloverPercent}
                {...policyForm.register('rolloverPercent', rolloverRules)}
              />
              {policyForm.formState.errors.rolloverPercent && (
                <ErrorMessage>{policyForm.formState.errors.rolloverPercent.message}</ErrorMessage>
              )}
            </Field>
            <Field>
              <Label htmlFor="terms-negotiatedOverageRateMicroCents">
                {t('orgDetail.credits.field.negotiatedOverageRateMicroCents')}
              </Label>
              <Input
                id="terms-negotiatedOverageRateMicroCents"
                type="text"
                invalid={!!policyForm.formState.errors.negotiatedOverageRateMicroCents}
                {...policyForm.register('negotiatedOverageRateMicroCents', optionalCreditsRules)}
              />
              {policyForm.formState.errors.negotiatedOverageRateMicroCents && (
                <ErrorMessage>
                  {policyForm.formState.errors.negotiatedOverageRateMicroCents.message}
                </ErrorMessage>
              )}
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
              <Input
                id="terms-dailyCutoffCredits"
                type="text"
                invalid={!!policyForm.formState.errors.dailyCutoffCredits}
                {...policyForm.register('dailyCutoffCredits', optionalCreditsRules)}
              />
              {policyForm.formState.errors.dailyCutoffCredits && (
                <ErrorMessage>{policyForm.formState.errors.dailyCutoffCredits.message}</ErrorMessage>
              )}
            </Field>
            <Field>
              <Label htmlFor="terms-weeklyCutoffCredits">{t('orgDetail.credits.field.weeklyCutoffCredits')}</Label>
              <Input
                id="terms-weeklyCutoffCredits"
                type="text"
                invalid={!!policyForm.formState.errors.weeklyCutoffCredits}
                {...policyForm.register('weeklyCutoffCredits', optionalCreditsRules)}
              />
              {policyForm.formState.errors.weeklyCutoffCredits && (
                <ErrorMessage>{policyForm.formState.errors.weeklyCutoffCredits.message}</ErrorMessage>
              )}
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field>
              <Label htmlFor="terms-dailyWarningCredits">{t('orgDetail.credits.field.dailyWarningCredits')}</Label>
              <Input
                id="terms-dailyWarningCredits"
                type="text"
                invalid={!!policyForm.formState.errors.dailyWarningCredits}
                {...policyForm.register('dailyWarningCredits', optionalCreditsRules)}
              />
              {policyForm.formState.errors.dailyWarningCredits && (
                <ErrorMessage>{policyForm.formState.errors.dailyWarningCredits.message}</ErrorMessage>
              )}
            </Field>
            <Field>
              <Label htmlFor="terms-weeklyWarningCredits">{t('orgDetail.credits.field.weeklyWarningCredits')}</Label>
              <Input
                id="terms-weeklyWarningCredits"
                type="text"
                invalid={!!policyForm.formState.errors.weeklyWarningCredits}
                {...policyForm.register('weeklyWarningCredits', optionalCreditsRules)}
              />
              {policyForm.formState.errors.weeklyWarningCredits && (
                <ErrorMessage>{policyForm.formState.errors.weeklyWarningCredits.message}</ErrorMessage>
              )}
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
