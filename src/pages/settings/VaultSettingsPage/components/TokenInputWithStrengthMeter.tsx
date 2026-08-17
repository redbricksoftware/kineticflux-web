// web/src/pages/settings/VaultSettingsPage/components/TokenInputWithStrengthMeter.tsx
import { useEffect, useEffectEvent, useMemo, useState } from 'react';
import { ZxcvbnFactory } from '@zxcvbn-ts/core';
import * as zxcvbnCommon from '@zxcvbn-ts/language-common';
import * as zxcvbnEn from '@zxcvbn-ts/language-en';
import { useTranslation } from 'react-i18next';
import { Input } from '@/components/ui';
import { MIN_ORG_TOKEN_LENGTH } from '../vaultConstants';

// @zxcvbn-ts v4: class-based factory replaces the v3 zxcvbnOptions.setOptions()
// + zxcvbnAsync() singleton; async scoring is instance.checkAsync().
const zxcvbnInstance = new ZxcvbnFactory({
  translations: zxcvbnEn.translations,
  graphs: zxcvbnCommon.adjacencyGraphs,
  dictionary: { ...zxcvbnCommon.dictionary, ...zxcvbnEn.dictionary },
});

export interface TokenValidity {
  valid: boolean;
  length: number;
  score: 0 | 1 | 2 | 3 | 4;
}

interface Props {
  value: string;
  onChange: (value: string, validity: TokenValidity) => void;
  inputId?: string;
  ariaLabel?: string;
}

export function TokenInputWithStrengthMeter({ value: externalValue, onChange, inputId, ariaLabel }: Props) {
  const { t } = useTranslation('vault');
  // Track internal value so the component works correctly even when the parent
  // doesn't feed the updated value back as a prop (e.g. in tests or uncontrolled usage).
  const [internalValue, setInternalValue] = useState(externalValue);
  const [score, setScore] = useState<0 | 1 | 2 | 3 | 4>(0);

  // Sync external → internal when the parent explicitly resets the value
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setInternalValue(externalValue);
  }, [externalValue]);

  useEffect(() => {
    let cancelled = false;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (internalValue.length === 0) { setScore(0); return; }
    void zxcvbnInstance.checkAsync(internalValue).then((r) => {
      if (cancelled) return;
      setScore(r.score as 0 | 1 | 2 | 3 | 4);
    });
    return () => { cancelled = true; };
  }, [internalValue]);

  const validity: TokenValidity = useMemo(() => ({
    valid: internalValue.length >= MIN_ORG_TOKEN_LENGTH && score >= 4,
    length: internalValue.length,
    score,
  }), [internalValue.length, score]);

  // The keystroke handler already notifies the parent synchronously on every
  // edit; this effect exists ONLY to re-notify after the ASYNC zxcvbn score
  // lands (which arrives a tick after the keystroke, so that keystroke's
  // notification carried a stale score). Wrap the notification in
  // useEffectEvent so it always sees the latest `onChange`, `internalValue`, and
  // `validity` while the effect itself keys solely on the primitive
  // `validity.score` — firing exactly when the async score changes, never on
  // parent `onChange` identity churn (the wizards pass an inline arrow) and
  // never double-notifying on a plain value edit.
  const notifyParent = useEffectEvent(() => {
    onChange(internalValue, validity);
  });
  useEffect(() => {
    notifyParent();
  }, [validity.score]);

  return (
    <div className="space-y-2">
      <Input
        id={inputId}
        type="text"
        aria-label={ariaLabel ?? t('wizard.init.step2.tokenLabel')}
        autoComplete="off"
        spellCheck={false}
        value={internalValue}
        onChange={(e) => {
          const next = e.target.value;
          setInternalValue(next);
          // synchronous validity uses the prior score; the effect above re-fires once zxcvbn re-scores
          onChange(next, { valid: next.length >= MIN_ORG_TOKEN_LENGTH && score >= 4, length: next.length, score });
        }}
        className="w-full font-mono"
      />
      <div className="text-xs text-zinc-600">
        {t('wizard.init.step2.tokenHint', {
          len: internalValue.length,
          strength: t(`wizard.init.step2.strength.${['veryWeak', 'weak', 'fair', 'good', 'strong'][score]}`),
        })}
      </div>
      <div className="h-1.5 w-full overflow-hidden rounded bg-zinc-200">
        <div
          className={`h-full transition-all ${score >= 4 ? 'bg-green-500' : score >= 3 ? 'bg-yellow-500' : 'bg-red-500'}`}
          style={{ width: `${(score / 4) * 100}%` }}
        />
      </div>
    </div>
  );
}
