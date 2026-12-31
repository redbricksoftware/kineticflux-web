import { Radio, RadioGroup } from '@headlessui/react';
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
    <RadioGroup
      value={pref}
      onChange={handleSelect}
      aria-label={t('theme.toggle')}
      className={cn('relative inline-flex rounded-full border border-border bg-muted p-0.5', className)}
    >
      <div
        className="absolute inset-y-0.5 w-[calc(33.333%-2px)] rounded-full bg-card-bg shadow transition-transform duration-200"
        style={{ transform: `translateX(calc(${selectedIndex * 100}% + ${selectedIndex * 2}px))` }}
        aria-hidden="true"
      />

      {OPTIONS.map(({ value: optValue, icon: Icon, labelKey }) => {
        const label = t(labelKey);
        return (
          <Radio
            key={optValue}
            value={optValue}
            aria-label={label}
            title={label}
            className={({ checked, focus }) =>
              cn(
                'relative z-10 flex h-7 w-7 cursor-pointer items-center justify-center rounded-full transition-colors focus:outline-none',
                checked ? 'text-fg' : 'text-muted-fg hover:text-fg',
                focus && 'ring-2 ring-ring',
              )
            }
          >
            <Icon size={14} />
          </Radio>
        );
      })}
    </RadioGroup>
  );
}
