import { useEffect, useState } from 'react';

interface Props {
  value: unknown;
  onChange: (v: unknown) => void;
}

// TODO(c5+): replace this textarea with the field-selector + JSON editor
// in the dedicated data-flow spec (see project_data-flow-direction-json-and-field-selector.md).
export function DataInput({ value, onChange }: Props) {
  const initial = value === undefined ? '' : JSON.stringify(value, null, 2);
  const [raw, setRaw] = useState(initial);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setRaw(value === undefined ? '' : JSON.stringify(value, null, 2));
    setError(null);
  }, [value]);

  return (
    <div className="flex flex-col gap-1">
      <textarea
        value={raw}
        onChange={(e) => { setRaw(e.target.value); setError(null); }}
        onBlur={() => {
          if (raw.trim() === '') { onChange(undefined); setError(null); return; }
          try {
            onChange(JSON.parse(raw));
            setError(null);
          } catch (err) {
            setError((err as Error).message);
          }
        }}
        rows={4}
        className="rounded border border-input bg-card-bg text-fg placeholder:text-muted-fg px-2 py-1 text-[11px] font-mono"
      />
      {error && <span role="alert" className="text-[10px] text-red-600 dark:text-red-400">{error}</span>}
    </div>
  );
}
