import { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';

export interface RecoveryConfigValue {
  threshold: number;
  totalShares: number;
  holderHints: string[];
}

interface Props {
  value: RecoveryConfigValue;
  onChange: (next: RecoveryConfigValue) => void;
}

export function RecoveryShareConfigForm({ value, onChange }: Props) {
  const { t } = useTranslation('vault');

  // Raw string state so userEvent.clear leaves an empty string rather than
  // snapping back to the numeric prop value mid-gesture.
  const [thresholdRaw, setThresholdRaw] = useState(String(value.threshold));
  const [totalSharesRaw, setTotalSharesRaw] = useState(String(value.totalShares));
  const [holderHints, setHolderHints] = useState(value.holderHints);

  // Sync inward only when the parent replaces the whole value object (e.g.
  // wizard stepping back/forward). Guard with JSON to avoid loops.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setThresholdRaw(String(value.threshold));
    setTotalSharesRaw(String(value.totalShares));
    setHolderHints(value.holderHints);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(value)]);

  const thresholdNum = parseInt(thresholdRaw, 10);
  const totalSharesNum = parseInt(totalSharesRaw, 10);
  const validThreshold = !isNaN(thresholdNum);
  const validTotal = !isNaN(totalSharesNum);
  const error =
    validThreshold && validTotal && thresholdNum > totalSharesNum
      ? t('wizard.init.step3.thresholdGtTotal')
      : null;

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
        <input
          type="text"
          inputMode="numeric"
          pattern="[0-9]*"
          aria-label={t('wizard.init.step3.threshold')}
          value={thresholdRaw}
          onChange={(e) => handleThresholdChange(e.target.value)}
          className="mt-1 rounded border border-zinc-300 px-2 py-1 text-sm w-24"
        />
      </label>
      <label className="block">
        <div className="text-sm font-medium">{t('wizard.init.step3.totalShares')}</div>
        <input
          type="text"
          inputMode="numeric"
          pattern="[0-9]*"
          aria-label={t('wizard.init.step3.totalShares')}
          value={totalSharesRaw}
          onChange={(e) => handleTotalChange(e.target.value)}
          className="mt-1 rounded border border-zinc-300 px-2 py-1 text-sm w-24"
        />
      </label>
      {error && <div className="text-xs text-red-600">{error}</div>}
      <div className="space-y-2">
        {holderHints.map((hint, i) => (
          <input
            key={i}
            type="text"
            placeholder={t('wizard.init.step3.holderHint', { i: i + 1 })}
            aria-label={t('wizard.init.step3.holderHint', { i: i + 1 })}
            value={hint}
            onChange={(e) => handleHint(i, e.target.value)}
            className="w-full rounded border border-zinc-300 px-2 py-1 text-sm"
          />
        ))}
      </div>
    </div>
  );
}
