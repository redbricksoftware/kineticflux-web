import { Sun, Moon, Monitor } from 'lucide-react';
import { useThemeStore, type ThemePref } from '@/stores/themeStore';
import { cn } from '@/lib/utils';

const OPTIONS: { value: ThemePref; icon: React.FC<{ size?: number }>; label: string }[] = [
  { value: 'light', icon: Sun, label: 'Light' },
  { value: 'dark', icon: Moon, label: 'Dark' },
  { value: 'system', icon: Monitor, label: 'System' },
];

interface ThemeToggleProps {
  className?: string;
  /** Controlled value — when provided the component is fully controlled. */
  value?: ThemePref;
  /** Called when the user picks a new option (controlled mode). */
  onChange?: (pref: ThemePref) => void;
}

/**
 * Segmented 3-button pill toggle: Light / Dark / System.
 *
 * - Uncontrolled (no value/onChange): reads/writes the themeStore directly.
 * - Controlled (value + onChange provided): acts as a pure UI input.
 */
export function ThemeToggle({ className, value, onChange }: ThemeToggleProps) {
  const storePref = useThemeStore((s) => s.pref);
  const setStorePref = useThemeStore((s) => s.setPref);

  const pref = value ?? storePref;

  function handleSelect(next: ThemePref) {
    if (onChange) {
      onChange(next);
    } else {
      setStorePref(next);
    }
  }

  const selectedIndex = OPTIONS.findIndex((o) => o.value === pref);

  return (
    <div
      className={cn('relative inline-flex rounded-full border border-border bg-muted p-0.5', className)}
      role="radiogroup"
      aria-label="Color theme"
    >
      {/* Sliding indicator */}
      <div
        className="absolute inset-y-0.5 w-[calc(33.333%-2px)] rounded-full bg-card-bg shadow transition-transform duration-200"
        style={{ transform: `translateX(calc(${selectedIndex * 100}% + ${selectedIndex * 2}px))` }}
        aria-hidden="true"
      />

      {OPTIONS.map(({ value: optValue, icon: Icon, label }) => (
        <button
          key={optValue}
          type="button"
          role="radio"
          aria-checked={pref === optValue}
          aria-label={label}
          title={label}
          onClick={() => handleSelect(optValue)}
          className={cn(
            'relative z-10 flex h-7 w-7 items-center justify-center rounded-full transition-colors',
            pref === optValue ? 'text-fg' : 'text-muted-fg hover:text-fg',
          )}
        >
          <Icon size={14} />
        </button>
      ))}
    </div>
  );
}
