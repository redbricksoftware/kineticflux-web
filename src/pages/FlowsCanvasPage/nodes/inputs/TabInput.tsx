interface Props {
  options: readonly string[];
  value: unknown;
  onChange: (v: string) => void;
}

export function TabInput({ options, value, onChange }: Props) {
  const v = typeof value === 'string' ? value : '';
  return (
    <div className="flex gap-1 rounded border border-zinc-300 p-0.5">
      {options.map((o) => {
        const active = o === v;
        return (
          <button
            key={o}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(o)}
            className={[
              'flex-1 rounded px-2 py-1 text-[11px]',
              active ? 'bg-zinc-900 text-white' : 'bg-white text-zinc-700',
            ].join(' ')}
          >
            {o}
          </button>
        );
      })}
    </div>
  );
}
