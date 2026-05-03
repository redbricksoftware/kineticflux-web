interface Props {
  value: unknown;
  onChange: (v: boolean) => void;
}

export function BooleanInput({ value, onChange }: Props) {
  const checked = value === true;
  return (
    <input
      type="checkbox"
      checked={checked}
      onChange={(e) => onChange(e.target.checked)}
    />
  );
}
