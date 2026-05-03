import { cn } from '@/lib/utils';
import { GRADIENTS } from '@/modals/TemplatesCatalogModal/gradients';

interface Props {
  value: string; // index as string, e.g. "0"
  onChange: (idx: string) => void;
}

export default function GradientPickerField({ value, onChange }: Props) {
  return (
    <div className="grid grid-cols-4 gap-2" role="group" aria-label="Gradient picker">
      {GRADIENTS.map((cls, i) => (
        <button
          key={i}
          type="button"
          aria-label={`Gradient ${i + 1}`}
          aria-pressed={value === String(i)}
          className={cn(
            'h-10 w-full rounded-md transition-shadow',
            cls,
            value === String(i) && 'ring-2 ring-offset-2 ring-fg',
          )}
          onClick={() => onChange(String(i))}
        />
      ))}
    </div>
  );
}
