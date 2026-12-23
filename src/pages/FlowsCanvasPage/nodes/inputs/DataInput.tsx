import { useEffect, useState } from 'react';
import { useIsCanvasReadOnly } from '@/canvas/CanvasModeContext';

interface Props {
  value: unknown;
  onChange: (v: unknown) => void;
}

const textOf = (value: unknown): string => (value === undefined ? '' : JSON.stringify(value, null, 2));

/** What the text says, or why it says nothing. */
function read(text: string): { value: unknown } | { error: string } {
  if (text.trim() === '') return { value: undefined };
  try {
    return { value: JSON.parse(text) as unknown };
  } catch (err) {
    return { error: (err as Error).message };
  }
}

/**
 * JSON is stored while it is typed, as soon as it can be read. Not only when the field is left: Cmd+S does not
 * leave it, and neither does a canvas that becomes read-only under it.
 */
export function DataInput({ value, onChange }: Props) {
  const readOnly = useIsCanvasReadOnly();
  const [raw, setRaw] = useState(() => textOf(value));
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    // web-24-F3: only another value replaces the text. The same one in other spaces is what is being typed.
    const typed = read(raw);
    if (!('value' in typed) || textOf(typed.value) !== textOf(value)) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setRaw(textOf(value));
      setError(null);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  const typed = read(raw);
  const unreadable = 'error' in typed ? typed.error : '';

  return (
    <div className="flex flex-col gap-1">
      <textarea
        ref={(field) => field?.setCustomValidity(unreadable)}
        onInvalid={() => setError(unreadable)} // on a save, which does not leave the field
        value={raw}
        readOnly={readOnly}
        aria-invalid={error ? true : undefined}
        onChange={(e) => {
          setRaw(e.target.value);
          setError(null);
          const typed = read(e.target.value);
          if ('value' in typed && textOf(typed.value) !== textOf(value)) onChange(typed.value);
        }}
        onBlur={() => {
          if (unreadable) setError(unreadable);
          else if ('value' in typed) setRaw(textOf(typed.value));
        }}
        rows={4}
        className="rounded border border-input bg-card-bg text-fg placeholder:text-muted-fg px-2 py-1 text-[11px] font-mono"
      />
      {error && <span role="alert" className="text-[10px] text-red-600 dark:text-red-400">{error}</span>}
    </div>
  );
}
