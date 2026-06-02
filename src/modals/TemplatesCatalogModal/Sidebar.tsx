import React from 'react';
import * as LucideIcons from 'lucide-react';
import { Bookmark, LayoutGrid, Sparkles } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';
import { useListCategories } from '@/api/categories/useListCategories';
import type { CategoryRowDTO } from '@kineticflux/shared-dto/templates/category.entity';

// ── Types ─────────────────────────────────────────────────────────────────────

export interface SidebarProps {
  activeKey: string;
  onSelect: (key: string) => void;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function resolveIcon(name: string | null): LucideIcons.LucideIcon | null {
  if (!name) return null;
  const icon = (LucideIcons as Record<string, unknown>)[name];
  if (!icon) return null;
  return icon as LucideIcons.LucideIcon;
}

interface NavRowProps {
  label: string;
  navKey: string;
  activeKey: string;
  onSelect: (key: string) => void;
  icon: React.ReactNode;
}

function NavRow({ label, navKey, activeKey, onSelect, icon }: NavRowProps) {
  const isActive = activeKey === navKey;
  return (
    // eslint-disable-next-line no-restricted-syntax -- aria-current nav item in a custom sidebar; no Catalyst intent equivalent for this pattern
    <button
      type="button"
      aria-current={isActive ? 'true' : undefined}
      onClick={() => onSelect(navKey)}
      className={cn(
        'flex w-full items-center gap-2 rounded-md px-3 py-2 text-sm transition-colors text-left',
        isActive
          ? 'bg-primary text-primary-foreground font-medium'
          : 'text-foreground hover:bg-accent',
      )}
    >
      <span className="shrink-0 h-4 w-4 flex items-center justify-center" aria-hidden="true">
        {icon}
      </span>
      <span className="truncate">{label}</span>
    </button>
  );
}

// ── Component ─────────────────────────────────────────────────────────────────

export function Sidebar({ activeKey, onSelect }: SidebarProps) {
  const { t } = useTranslation('flows');
  const { data: categoriesData } = useListCategories();
  const categories: CategoryRowDTO[] = (categoriesData ?? [])
    .slice()
    .sort((a, b) => a.name.localeCompare(b.name));

  return (
    <nav
      aria-label={t('templates.modal.sidebar.ariaLabel')}
      className="flex h-full w-48 shrink-0 flex-col gap-0.5 overflow-y-auto border-r border-border bg-background p-2"
    >
      {/* Permanent rows */}
      <NavRow
        navKey="get-started"
        label={t('templates.modal.sidebar.getStarted')}
        activeKey={activeKey}
        onSelect={onSelect}
        icon={<Sparkles size={16} />}
      />
      <NavRow
        navKey="all"
        label={t('templates.modal.sidebar.allTemplates')}
        activeKey={activeKey}
        onSelect={onSelect}
        icon={<LayoutGrid size={16} />}
      />
      <NavRow
        navKey="saved"
        label={t('templates.modal.sidebar.saved')}
        activeKey={activeKey}
        onSelect={onSelect}
        icon={<Bookmark size={16} />}
      />

      {/* Divider + categories */}
      {categories.length > 0 && (
        <>
          <hr className="my-1 border-border" />
          {categories.map((cat) => {
            const IconCmp = resolveIcon(cat.icon);
            return (
              <NavRow
                key={cat.categoryId}
                navKey={cat.name}
                label={cat.name}
                activeKey={activeKey}
                onSelect={onSelect}
                icon={IconCmp ? React.createElement(IconCmp, { size: 16 }) : null}
              />
            );
          })}
        </>
      )}
    </nav>
  );
}
