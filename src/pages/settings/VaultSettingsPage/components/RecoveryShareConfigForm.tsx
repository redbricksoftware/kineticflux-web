import { useEffect, useEffectEvent, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Input } from '@/components/ui';

export interface RecoveryConfigValue {
  threshold: number;
  totalShares: number;
  holderHints: string[];
}

interface Props {
  value: RecoveryConfigValue;
  onChange: (next: RecoveryConfigValue) => void;
  /**
   * Optional: informed whenever the form's internal validity changes (e.g.
   * threshold > totalShares). Callers that gate a Continue/Confirm button on
   * an irreversible submit (AddRecoverySharesWizard, InitVaultWizard) wire
   * this; existing callers that omit it are unaffected.
   */
  onValidityChange?: (valid: boolean) => void;
}

export function RecoveryShareConfigForm({ value, onChange, onValidityChange }: Props) {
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

  const thresholdNum = parseInt(thresholdRaw, 10);
  const totalSharesNum = parseInt(totalSharesRaw, 10);
  const validThreshold = !isNaN(thresholdNum);
  const validTotal = !isNaN(totalSharesNum);
  const error =
    validThreshold && validTotal && thresholdNum > totalSharesNum
      ? t('wizard.init.step3.thresholdGtTotal')
      : null;
  // A config is submittable when both fields parse to positive integers and
  // threshold does not exceed totalShares (the same rule `error` guards).
  const isValid = validThreshold && validTotal && thresholdNum >= 1 && totalSharesNum >= 1 && thresholdNum <= totalSharesNum;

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

  function handleThresholdChange(raw: string) {
    setThresholdRaw(raw);
    const n = parseInt(raw, 10);
    if (!isNaN(n)) {
      onChange({ threshold: n, totalShares: totalSharesNum || value.totalShares, holderHints });
    }
  }

  function handleTotalChange(raw: string) {
    setTotalSharesRaw(raw);
    const n = parseInt(raw, 10);
    if (!isNaN(n)) {
      const hints = holderHints.slice(0, n);
      while (hints.length < n) hints.push('');
      setHolderHints(hints);
      onChange({ threshold: thresholdNum || value.threshold, totalShares: n, holderHints: hints });
    }
  }

  function handleHint(i: number, s: string) {
    const hints = holderHints.slice();
    hints[i] = s;
    setHolderHints(hints);
    onChange({
      threshold: thresholdNum || value.threshold,
      totalShares: totalSharesNum || value.totalShares,
      holderHints: hints,
    });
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
