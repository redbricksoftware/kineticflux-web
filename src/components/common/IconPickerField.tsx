import React, { useEffect, useRef, useState } from 'react';
import type { LucideIcon } from 'lucide-react';
import {
  FileText, Briefcase, Database, Cloud, Bot, Mail,
  MessageSquare, Workflow, Zap, Globe,
  Settings, Server, Shield, Key, Lock, Code,
  Terminal, GitBranch, CheckCircle, AlertTriangle,
  Bell, Calendar, BarChart, PieChart, Table, List,
  Users, User, CreditCard, ShoppingCart, Tag, Layers,
  Package, Truck, MapPin, Link, ExternalLink, Upload,
  Download, RefreshCw, Repeat, Clock, Timer, Activity,
  Cpu, HardDrive, Network, Webhook,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { SecondaryButton, Input } from '@/components/ui';
import { cn } from '@/lib/utils';

// Explicit map — only the icons actually offered in the picker are imported.
// This replaces `import * as LucideIcons` which pulled the whole icon bundle
// (~5k icons) into the chunk (W4 bundle fix).
// Note: 'Slack' and 'Github' were previously listed but are not exported by the
// installed version of lucide-react — they are omitted here rather than silently
// returning null from resolveIcon as the old code did.
const ICON_MAP: Record<string, LucideIcon> = {
  FileText, Briefcase, Database, Cloud, Bot, Mail,
  MessageSquare, Workflow, Zap, Globe,
  Settings, Server, Shield, Key, Lock, Code,
  Terminal, GitBranch, CheckCircle, AlertTriangle,
  Bell, Calendar, BarChart, PieChart, Table, List,
  Users, User, CreditCard, ShoppingCart, Tag, Layers,
  Package, Truck, MapPin, Link, ExternalLink, Upload,
  Download, RefreshCw, Repeat, Clock, Timer, Activity,
  Cpu, HardDrive, Network, Webhook,
};

const COMMON_ICONS: string[] = Object.keys(ICON_MAP);

const DEFAULT_ICON = 'FileText';

interface Props {
  value: string;
  onChange: (iconName: string) => void;
}

function resolveIcon(name: string): LucideIcon | null {
  return ICON_MAP[name] ?? null;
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
      if (e.key !== 'Escape') return;
      // A dialog around the picker listens on window: this Escape is not for it.
      e.preventDefault();
      e.stopPropagation();
      setOpen(false);
      containerRef.current?.querySelector('button')?.focus();
    }
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [open]);

  return (
    <div ref={containerRef} className="relative inline-block">
      <div className="flex items-center gap-2">
        <span
          className="flex h-9 w-9 items-center justify-center rounded-md border border-zinc-950/10 bg-zinc-50 text-zinc-700 dark:border-white/10 dark:bg-zinc-900 dark:text-zinc-300"
          aria-hidden="true"
        >
          {activeIconCmp ? React.createElement(activeIconCmp, { size: 18 }) : null}
        </span>
        <SecondaryButton
          type="button"
          onClick={() => {
            setQuery('');
            setOpen((prev) => !prev);
          }}
          aria-expanded={open}
          aria-haspopup="true"
          aria-label={t('iconPicker.change')}
        >
          {t('iconPicker.change')}
        </SecondaryButton>
      </div>

      {open && (
        <div
          role="dialog"
          aria-label={t('iconPicker.dialogLabel')}
          className={cn(
            'absolute left-0 top-full z-50 mt-1 w-64 rounded-md border border-zinc-950/10 bg-white p-3 shadow-lg dark:border-white/10 dark:bg-zinc-900',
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
              <p className="col-span-6 py-2 text-center text-xs text-zinc-500">{t('iconPicker.noIconsFound')}</p>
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
                    'flex h-8 w-8 items-center justify-center rounded-md transition-colors hover:bg-zinc-100 dark:hover:bg-zinc-800',
                    isSelected && 'bg-zinc-950 text-white dark:bg-white dark:text-zinc-950',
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
