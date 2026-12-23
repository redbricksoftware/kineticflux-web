import { useEffect, useState } from 'react';
import { useIsCanvasReadOnly } from '@/canvas/CanvasModeContext';

interface Props {
  value: unknown;
  onChange: (v: unknown) => void;
}

export function DataInput({ value, onChange }: Props) {
  const readOnly = useIsCanvasReadOnly();
  const initial = value === undefined ? '' : JSON.stringify(value, null, 2);
  const [raw, setRaw] = useState(initial);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    // web-24-F3: only resync when the serialized value ACTUALLY changed vs what
    // is already in `raw`. A referentially-new but semantically-equal `value`
    // (e.g. node data rebuilt on an unrelated field change) must not clobber
    // in-progress JSON the user is typing.
    const incoming = value === undefined ? '' : JSON.stringify(value, null, 2);
    if (incoming !== raw) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setRaw(incoming);
      setError(null);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  return (
    <div className="flex flex-col gap-1">
      <textarea
        value={raw}
        readOnly={readOnly}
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
