import React, { useEffect, useRef, useState } from 'react';
import * as LucideIcons from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';

const COMMON_ICONS: string[] = [
  'FileText', 'Briefcase', 'Database', 'Cloud', 'Bot', 'Mail',
  'MessageSquare', 'Slack', 'Github', 'Workflow', 'Zap', 'Globe',
  'Settings', 'Server', 'Shield', 'Key', 'Lock', 'Code',
  'Terminal', 'GitBranch', 'CheckCircle', 'AlertTriangle',
  'Bell', 'Calendar', 'BarChart', 'PieChart', 'Table', 'List',
  'Users', 'User', 'CreditCard', 'ShoppingCart', 'Tag', 'Layers',
  'Package', 'Truck', 'MapPin', 'Link', 'ExternalLink', 'Upload',
  'Download', 'RefreshCw', 'Repeat', 'Clock', 'Timer', 'Activity',
  'Cpu', 'HardDrive', 'Network', 'Webhook',
];

const DEFAULT_ICON = 'FileText';

interface Props {
  value: string;
  onChange: (iconName: string) => void;
}

function resolveIcon(name: string): LucideIcons.LucideIcon | null {
  const icon = (LucideIcons as Record<string, unknown>)[name];
  if (!icon) return null;
  return icon as LucideIcons.LucideIcon;
}

export default function IconPickerField({ value, onChange }: Props) {
  const { t } = useTranslation('common');
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const containerRef = useRef<HTMLDivElement>(null);

  const activeIconName = value || DEFAULT_ICON;
  const activeIconCmp = resolveIcon(activeIconName) ?? resolveIcon(DEFAULT_ICON);

  const filtered = COMMON_ICONS.filter((name) =>
    name.toLowerCase().includes(query.toLowerCase()),
  );

  useEffect(() => {
    if (!open) return;
    function handlePointerDown(e: PointerEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener('pointerdown', handlePointerDown);
    return () => document.removeEventListener('pointerdown', handlePointerDown);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpen(false);
    }
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [open]);

  return (
    <div ref={containerRef} className="relative inline-block">
      <div className="flex items-center gap-2">
        <span
          className="flex h-9 w-9 items-center justify-center rounded-md border border-border bg-muted text-fg"
          aria-hidden="true"
        >
          {activeIconCmp ? React.createElement(activeIconCmp, { size: 18 }) : null}
        </span>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => {
            setQuery('');
            setOpen((prev) => !prev);
          }}
          aria-expanded={open}
          aria-haspopup="true"
          aria-label={t('iconPicker.change')}
        >
          {t('iconPicker.change')}
        </Button>
      </div>

      {open && (
        <div
          role="dialog"
          aria-label={t('iconPicker.dialogLabel')}
          className={cn(
            'absolute left-0 top-full z-50 mt-1 w-64 rounded-md border border-border bg-bg p-3 shadow-lg',
          )}
        >
          <Input
            placeholder={t('iconPicker.searchPlaceholder')}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="mb-2 h-8 text-xs"
            autoFocus
            aria-label={t('iconPicker.searchAriaLabel')}
          />
          <div
            className="grid max-h-48 grid-cols-6 gap-1 overflow-y-auto"
            role="listbox"
            aria-label={t('iconPicker.iconsLabel')}
          >
            {filtered.length === 0 && (
              <p className="col-span-6 py-2 text-center text-xs text-muted-fg">{t('iconPicker.noIconsFound')}</p>
            )}
            {filtered.map((name) => {
              const Icon = resolveIcon(name);
              if (!Icon) return null;
              const isSelected = name === activeIconName;
              return (
                <button
                  key={name}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  aria-label={name}
                  title={name}
                  className={cn(
                    'flex h-8 w-8 items-center justify-center rounded-md transition-colors hover:bg-muted',
                    isSelected && 'bg-primary text-primary-fg',
                  )}
                  onClick={() => {
                    onChange(name);
                    setOpen(false);
                  }}
                >
                  {React.createElement(Icon, { size: 16 })}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
