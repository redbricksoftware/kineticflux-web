interface Props {
  value: unknown;
  onChange: (v: number | undefined) => void;
}

export function IntegerInput({ value, onChange }: Props) {
  const v = typeof value === 'number' ? value : '';
  return (
    <input
      type="number"
      step={1}
      value={v}
      onChange={(e) => {
        const raw = e.target.value;
        if (raw === '') return onChange(undefined);
        const parsed = Number.parseInt(raw, 10);
        onChange(Number.isInteger(parsed) ? parsed : undefined);
      }}
      className="rounded border border-input bg-card-bg text-fg placeholder:text-muted-fg px-2 py-1 text-[11px]"
    />
  );
}
