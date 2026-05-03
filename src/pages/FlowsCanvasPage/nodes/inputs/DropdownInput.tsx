interface Props {
  options: readonly string[];
  value: unknown;
  onChange: (v: string) => void;
}

export function DropdownInput({ options, value, onChange }: Props) {
  const v = typeof value === 'string' ? value : '';
  return (
    <select
      value={v}
      onChange={(e) => onChange(e.target.value)}
      className="rounded border border-zinc-300 px-2 py-1 text-[11px]"
    >
      <option value="">—</option>
      {options.map((o) => <option key={o} value={o}>{o}</option>)}
    </select>
  );
}
