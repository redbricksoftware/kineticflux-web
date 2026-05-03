interface Props {
  options: readonly string[];
  value: unknown;
  onChange: (v: string[]) => void;
}

export function MultiselectInput({ options, value, onChange }: Props) {
  const selected: string[] = Array.isArray(value) ? (value as string[]) : [];
  return (
    <div className="flex flex-col gap-1">
      {options.map((o) => {
        const checked = selected.includes(o);
        return (
          <label key={o} className="flex items-center gap-1.5 text-[11px]">
            <input
              type="checkbox"
              checked={checked}
              aria-label={o}
              onChange={() =>
                onChange(checked ? selected.filter((v) => v !== o) : [...selected, o])
              }
            />
            <span>{o}</span>
          </label>
        );
      })}
    </div>
  );
}
