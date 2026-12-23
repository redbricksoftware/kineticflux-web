import { useContext, useEffect, useId, useRef } from 'react';
import { readNumber, useNumberText } from '@/components/ui';
import { InputLabelContext } from './inputLabelContext';

interface Props {
  value: unknown;
  /** The value of a run when the field is empty. */
  placeholder?: string;
  onChange: (v: number | undefined) => void;
}

const LIMITS = { whole: true };
const STEPS: Record<string, number> = { ArrowUp: 1, ArrowDown: -1 };

/**
 * Stored while it is typed. Text that is no whole number changes nothing, and a save is refused for it.
 * If the field goes away with such text, as when another step is chosen, the value from before stays:
 * not what was read on the way, such as the 4 of "4-" (web-931-01).
 */
export function IntegerInput({ value, placeholder, onChange }: Props) {
  const store = (v: number | undefined) => { if (!Number.isNaN(v)) onChange(v); };
  const { error, isRefused, field } = useNumberText(value, store, LIMITS);
  const labelId = useContext(InputLabelContext);
  const errorId = useId();

  const before = useRef(value);
  const undo = useRef<(() => void) | null>(null);
  useEffect(() => {
    undo.current = isRefused && !Object.is(value, before.current) ? () => onChange(before.current as number | undefined) : null;
  });
  useEffect(() => () => undo.current?.(), []);

  const read = readNumber(field.value, LIMITS);
  return (
    <div className="flex flex-col gap-1">
      <input
        type="text"
        role="spinbutton"
        inputMode="numeric"
        aria-labelledby={labelId}
        aria-valuenow={Number.isNaN(read) ? undefined : read}
        aria-valuetext={field.value || undefined}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : undefined}
        placeholder={placeholder}
        {...field}
        onFocus={() => { if (!isRefused) before.current = value; }}
        onKeyDown={(e) => {
          const step = STEPS[e.key];
          if (step === undefined || Number.isNaN(read)) return;
          e.preventDefault(); // the caret would jump
          const next = (read ?? readNumber(placeholder ?? '', LIMITS) ?? 0) + step;
          if (Number.isSafeInteger(next)) onChange(next);
        }}
        className="rounded border border-input bg-card-bg text-fg placeholder:text-muted-fg px-2 py-1 text-[11px]"
      />
      {error && <span id={errorId} role="alert" className="text-[10px] text-red-600 dark:text-red-400">{error}</span>}
    </div>
  );
}
