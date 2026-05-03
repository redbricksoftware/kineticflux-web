import { cn } from '@/lib/utils';

const GRADIENTS = [
  'bg-gradient-to-br from-slate-400 to-slate-600',
  'bg-gradient-to-br from-blue-400 to-blue-600',
  'bg-gradient-to-br from-indigo-400 to-indigo-600',
  'bg-gradient-to-br from-violet-400 to-violet-600',
  'bg-gradient-to-br from-emerald-400 to-emerald-600',
  'bg-gradient-to-br from-amber-400 to-amber-600',
  'bg-gradient-to-br from-rose-400 to-rose-600',
  'bg-gradient-to-br from-stone-400 to-stone-600',
  'bg-gradient-to-br from-cyan-400 to-blue-500',
  'bg-gradient-to-br from-fuchsia-400 to-pink-500',
  'bg-gradient-to-br from-teal-400 to-emerald-500',
  'bg-gradient-to-br from-orange-400 to-rose-500',
];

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
            value === String(i) && 'ring-2 ring-offset-2 ring-foreground',
          )}
          onClick={() => onChange(String(i))}
        />
      ))}
    </div>
  );
}
