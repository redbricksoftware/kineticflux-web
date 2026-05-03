interface Props {
  value: unknown;
  onChange: (v: string) => void;
}

export function StringInput({ value, onChange }: Props) {
  const v = typeof value === 'string' ? value : '';
  return (
    <input
      type="text"
      value={v}
      onChange={(e) => onChange(e.target.value)}
      className="rounded border border-zinc-300 px-2 py-1 text-[11px]"
    />
  );
}
