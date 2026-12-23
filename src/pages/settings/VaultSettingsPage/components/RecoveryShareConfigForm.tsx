import { useEffect, useEffectEvent, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Input } from '@/components/ui';
import type { RecoveryShareLimits } from '../vaultConstants';

export interface RecoveryConfigValue {
  threshold: number;
  totalShares: number;
  holderHints: string[];
}

interface Props {
  value: RecoveryConfigValue;
  onChange: (next: RecoveryConfigValue) => void;
  /** They differ between the endpoints of svc. */
  limits: RecoveryShareLimits;
  /**
   * Optional: informed whenever the form's internal validity changes (e.g.
   * threshold > totalShares). Callers that gate a Continue/Confirm button on
   * an irreversible submit (AddRecoverySharesWizard, InitVaultWizard) wire
   * this; existing callers that omit it are unaffected.
   */
  onValidityChange?: (valid: boolean) => void;
}

export function RecoveryShareConfigForm({ value, onChange, limits, onValidityChange }: Props) {
  const { t } = useTranslation('vault');

  // Raw string state so userEvent.clear leaves an empty string rather than
  // snapping back to the numeric prop value mid-gesture.
  const [thresholdRaw, setThresholdRaw] = useState(String(value.threshold));
  const [totalSharesRaw, setTotalSharesRaw] = useState(String(value.totalShares));
  const [holderHints, setHolderHints] = useState(value.holderHints);

  // PATTERN-RENDERSYNC: sync inward when the parent replaces the whole value
  // object (e.g. wizard stepping back/forward). Sentinel starts undefined so a
  // mount-with-data / cache-hit still triggers the first sync.
  const [syncedValue, setSyncedValue] = useState<RecoveryConfigValue | undefined>(undefined);
  if (value !== syncedValue) {
    setSyncedValue(value);
    setThresholdRaw(String(value.threshold));
    setTotalSharesRaw(String(value.totalShares));
    setHolderHints(value.holderHints);
  }

  const wholeIn = (raw: string, [min, max]: readonly [number, number]) => /^\d+$/.test(raw.trim()) && Number(raw) >= min && Number(raw) <= max;
  const validThreshold = wholeIn(thresholdRaw, limits.threshold);
  const validTotal = wholeIn(totalSharesRaw, limits.totalShares);
  const isValid = validThreshold && validTotal && Number(thresholdRaw) <= Number(totalSharesRaw);
  const range = ([min, max]: readonly [number, number]) => ({ min, max });
  let error: string | null = null;
  if (thresholdRaw && !validThreshold) error = t('wizard.init.step3.thresholdRange', range(limits.threshold));
  else if (totalSharesRaw && !validTotal) error = t('wizard.init.step3.totalRange', range(limits.totalShares));
  else if (validThreshold && validTotal && !isValid) error = t('wizard.init.step3.thresholdGtTotal');

  // Notify the parent whenever validity flips. useEffectEvent keeps this
  // keyed on the primitive `isValid` (never re-firing on parent re-renders
  // that pass a fresh inline `onValidityChange` reference) while always
  // reading the latest callback — same pattern as TokenInputWithStrengthMeter.
  const notifyValidity = useEffectEvent((valid: boolean) => {
    onValidityChange?.(valid);
  });
  useEffect(() => {
    notifyValidity(isValid);
  }, [isValid]);

  /** The parent only gets what svc takes; until then the validity above blocks its button. */
  function emit(threshold: string, totalShares: string, hints: string[]) {
    if (!wholeIn(threshold, limits.threshold) || !wholeIn(totalShares, limits.totalShares) || Number(threshold) > Number(totalShares)) return;
    onChange({ threshold: Number(threshold), totalShares: Number(totalShares), holderHints: hints });
  }

  function handleThresholdChange(raw: string) {
    setThresholdRaw(raw);
    emit(raw, totalSharesRaw, holderHints);
  }

  function handleTotalChange(raw: string) {
    setTotalSharesRaw(raw);
    if (!wholeIn(raw, limits.totalShares)) return;
    const hints = Array.from({ length: Number(raw) }, (_, i) => holderHints[i] ?? '');
    setHolderHints(hints);
    emit(thresholdRaw, raw, hints);
  }

  function handleHint(i: number, s: string) {
    const hints = holderHints.with(i, s);
    setHolderHints(hints);
    emit(thresholdRaw, totalSharesRaw, hints);
  }

  return (
    <div className="space-y-3">
      <label className="block">
        <div className="text-sm font-medium">{t('wizard.init.step3.threshold')}</div>
        <Input
          type="text"
          inputMode="numeric"
          pattern="[0-9]*"
          aria-label={t('wizard.init.step3.threshold')}
          value={thresholdRaw}
          onChange={(e) => handleThresholdChange(e.target.value)}
          className="mt-1 w-24"
        />
      </label>
      <label className="block">
        <div className="text-sm font-medium">{t('wizard.init.step3.totalShares')}</div>
        <Input
          type="text"
          inputMode="numeric"
          pattern="[0-9]*"
          aria-label={t('wizard.init.step3.totalShares')}
          value={totalSharesRaw}
          onChange={(e) => handleTotalChange(e.target.value)}
          className="mt-1 w-24"
        />
      </label>
      {error && <div role="alert" className="text-xs text-red-600 dark:text-red-400">{error}</div>}
      <div className="space-y-2">
        {holderHints.map((hint, i) => (
          <Input
            key={`holder-hint-${i}`}
            type="text"
            placeholder={t('wizard.init.step3.holderHint', { i: i + 1 })}
            aria-label={t('wizard.init.step3.holderHint', { i: i + 1 })}
            value={hint}
            onChange={(e) => handleHint(i, e.target.value)}
          />
        ))}
      </div>
    </div>
  );
}
