import { useNumberText } from '@/components/ui';

interface Props {
  value: unknown;
  /** The value of a run when the field is empty. */
  placeholder?: string;
  onChange: (v: number | undefined) => void;
}

const LIMITS = { whole: true };

/** Stored while it is typed. Text that is no whole number changes nothing, and a save is refused for it. */
export function IntegerInput({ value, placeholder, onChange }: Props) {
  const { error, field } = useNumberText(value, (v) => { if (!Number.isNaN(v)) onChange(v); }, LIMITS);
  return (
    <div className="flex flex-col gap-1">
      <input
        type="text"
        aria-invalid={error ? true : undefined}
        placeholder={placeholder}
        {...field}
        className="rounded border border-input bg-card-bg text-fg placeholder:text-muted-fg px-2 py-1 text-[11px]"
      />
      {error && <span role="alert" className="text-[10px] text-red-600 dark:text-red-400">{error}</span>}
    </div>
  );
}
