import { useMemo, useState } from 'react';
import { ZxcvbnFactory } from '@zxcvbn-ts/core';
import * as zxcvbnCommon from '@zxcvbn-ts/language-common';
import * as zxcvbnEn from '@zxcvbn-ts/language-en';
import { useTranslation } from 'react-i18next';
import { Input } from '@/components/ui';

// @zxcvbn-ts v4: class-based factory replaces the v3 zxcvbnOptions.setOptions()
// + zxcvbn() singleton. Scoring + ZxcvbnResult.score semantics are unchanged.
const zxcvbnInstance = new ZxcvbnFactory({
  translations: zxcvbnEn.translations,
  graphs: zxcvbnCommon.adjacencyGraphs,
  dictionary: { ...zxcvbnCommon.dictionary, ...zxcvbnEn.dictionary },
});

// Mirrors the server-authoritative gate (svc passwordStrength.util):
// length >= 12 AND zxcvbn score >= 3.
export const PASSWORD_MIN_LENGTH = 12;
export const PASSWORD_MIN_SCORE = 3;

export interface PasswordValidity {
  valid: boolean;
  length: number;
  score: 0 | 1 | 2 | 3 | 4;
}

interface Props {
  value: string;
  onChange: (value: string, validity: PasswordValidity) => void;
  /** zxcvbn user-context (email, name) so identifier-derived passwords score lower. */
  userInputs?: string[];
  inputId?: string;
  ariaLabel?: string;
  autoComplete?: string;
}

// Scored synchronously so the reported validity is never stale relative to the
// keystroke that produced it (callers gate submit on `validity.score`).
function scoreOf(password: string, userInputs: string[]): 0 | 1 | 2 | 3 | 4 {
  if (password.length === 0) return 0;
  return zxcvbnInstance.check(password, userInputs).score as 0 | 1 | 2 | 3 | 4;
}

function validityOf(password: string, userInputs: string[]): PasswordValidity {
  const score = scoreOf(password, userInputs);
  return {
    valid: password.length >= PASSWORD_MIN_LENGTH && score >= PASSWORD_MIN_SCORE,
    length: password.length,
    score,
  };
}

export function PasswordStrengthField({
  value: externalValue,
  onChange,
  userInputs = [],
  inputId,
  ariaLabel,
  autoComplete = 'new-password',
}: Props) {
  const { t } = useTranslation('common');
  const [internalValue, setInternalValue] = useState(externalValue);

  // PATTERN-RENDERSYNC: sentinel starts undefined so a cache-hit / mount-with-data
  // still triggers the first sync. Effect-based setState is NOT used here because
  // it allows a render with stale internalValue between the prop change and the
  // effect firing — which can clobber an in-flight keystroke.
  const [syncedExternal, setSyncedExternal] = useState<string | undefined>(undefined);
  if (externalValue !== syncedExternal) {
    setSyncedExternal(externalValue);
    setInternalValue(externalValue);
  }

  const userInputsKey = userInputs.join(' ');
  const score = useMemo(
    () => scoreOf(internalValue, userInputs),
    // userInputsKey is a stable serialization of userInputs
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [internalValue, userInputsKey],
  );

  return (
    <div className="space-y-2">
      <Input
        id={inputId}
        type="password"
        aria-label={ariaLabel}
        autoComplete={autoComplete}
        value={internalValue}
        onChange={(e) => {
          const next = e.target.value;
          setInternalValue(next);
          onChange(next, validityOf(next, userInputs));
        }}
      />
      {internalValue.length > 0 && (
        <>
          <div className="text-xs text-muted-fg">
            {t('passwordStrength.hint', {
              len: internalValue.length,
              strength: t(`passwordStrength.strength.${score}`),
            })}
          </div>
          <div
            className="h-1.5 w-full overflow-hidden rounded bg-zinc-200"
            role="progressbar"
            aria-label={t('passwordStrength.meterLabel')}
            aria-valuemin={0}
            aria-valuemax={4}
            aria-valuenow={score}
          >
            <div
              className={`h-full transition-all ${score >= 3 ? 'bg-green-500' : score >= 2 ? 'bg-yellow-500' : 'bg-red-500'}`}
              style={{ width: `${(score / 4) * 100}%` }}
            />
          </div>
        </>
      )}
    </div>
  );
}
