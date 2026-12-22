interface Props {
  value: unknown;
  /** The value of a run when the field is empty. */
  placeholder?: string;
  onChange: (v: number | undefined) => void;
  /** Lower bound (inclusive). When provided, values below min are clamped on blur. */
  min?: number;
  /** Upper bound (inclusive). When provided, values above max are clamped on blur. */
  max?: number;
}

export function IntegerInput({ value, placeholder, onChange, min, max }: Props) {
  const v = typeof value === 'number' ? value : '';
  return (
    <input
      type="number"
      step={1}
      min={min}
      max={max}
      value={v}
      placeholder={placeholder}
      onChange={(e) => {
        const raw = e.target.value;
        if (raw === '') return onChange(undefined);
        let parsed = Number.parseInt(raw, 10);
        if (!Number.isInteger(parsed)) return onChange(undefined);
        // Clamp to declared bounds if provided.
        if (min !== undefined && parsed < min) parsed = min;
        if (max !== undefined && parsed > max) parsed = max;
        onChange(parsed);
      }}
      className="rounded border border-input bg-card-bg text-fg placeholder:text-muted-fg px-2 py-1 text-[11px]"
    />
  );
}
