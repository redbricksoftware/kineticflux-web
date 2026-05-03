interface Props {
  value: unknown;
  onChange: (v: string) => void;
}

export function MultilineStringInput({ value, onChange }: Props) {
  const v = typeof value === 'string' ? value : '';
  return (
    <textarea
      value={v}
      onChange={(e) => onChange(e.target.value)}
      rows={3}
      className="rounded border border-zinc-300 px-2 py-1 text-[11px] font-mono"
    />
  );
}
