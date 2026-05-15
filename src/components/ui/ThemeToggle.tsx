import { Sun, Moon, Monitor } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useThemeStore, type ThemePref } from '@/stores/themeStore';
import { cn } from '@/lib/utils';

const OPTIONS: { value: ThemePref; icon: React.FC<{ size?: number }>; labelKey: string }[] = [
  { value: 'light', icon: Sun, labelKey: 'theme.light' },
  { value: 'dark', icon: Moon, labelKey: 'theme.dark' },
  { value: 'system', icon: Monitor, labelKey: 'theme.system' },
];

interface ThemeToggleProps {
  className?: string;
  value?: ThemePref;
  onChange?: (pref: ThemePref) => void;
}

export function ThemeToggle({ className, value, onChange }: ThemeToggleProps) {
  const { t } = useTranslation('common');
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
      aria-label={t('theme.toggle')}
    >
      <div
        className="absolute inset-y-0.5 w-[calc(33.333%-2px)] rounded-full bg-card-bg shadow transition-transform duration-200"
        style={{ transform: `translateX(calc(${selectedIndex * 100}% + ${selectedIndex * 2}px))` }}
        aria-hidden="true"
      />

      {OPTIONS.map(({ value: optValue, icon: Icon, labelKey }) => {
        const label = t(labelKey);
        return (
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
        );
      })}
    </div>
  );
}
