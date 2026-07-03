import { createElement } from 'react';
import { ChevronDown, ChevronRight, Plug2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { ComponentManifestDTO } from '@kineticflux/shared-dto/components/component.dto';
import { resolveIcon } from '@/lib/resolveIcon';
import { PaletteItem } from './PaletteItem';

interface Props {
  vendorDisplayName: string;
  vendorIcon: string;
  items: ReadonlyArray<ComponentManifestDTO>;
  collapsed: boolean;
  onToggle: () => void;
  /** WEB-XUX-004: keyboard/click equivalent of dragging a tile onto the canvas. */
  onAddComponent?: (componentId: string) => void;
}

export function VendorRow({
  vendorDisplayName,
  vendorIcon,
  items,
  collapsed,
  onToggle,
  onAddComponent,
}: Props) {
  const { t } = useTranslation('canvas');
  const resolved = resolveIcon(vendorIcon);
  const iconCmp = resolved ?? Plug2;
  if (!resolved && import.meta.env.DEV) {
    console.warn(
      `[VendorRow] missing vendorIcon for vendor "${vendorDisplayName}", falling back to Plug2`,
    );
  }
  const aria = collapsed
    ? t('palette.vendor.expandAria', { vendor: vendorDisplayName })
    : t('palette.vendor.collapseAria', { vendor: vendorDisplayName });

  return (
    <>
      {/* eslint-disable-next-line no-restricted-syntax -- vendor-group collapse toggle with aria-expanded; collapses/expands a group of palette items; no intent toggle variant exists */}
      <button
        type="button"
        onClick={onToggle}
        aria-label={aria}
        aria-expanded={!collapsed}
        className="flex w-full items-center gap-2 rounded border border-border bg-card-bg text-fg px-2 py-1.5 text-xs hover:border-ring hover:shadow-sm"
      >
        <span className="shrink-0 text-muted-fg" aria-hidden="true">
          {createElement(iconCmp, { size: 16 })}
        </span>
        <span className="font-medium leading-tight text-left flex-1">{vendorDisplayName}</span>
        <span className="text-[10px] text-muted-fg font-normal">({items.length})</span>
        {createElement(collapsed ? ChevronRight : ChevronDown, {
          size: 14,
          className: 'text-muted-fg shrink-0',
        })}
      </button>
      {!collapsed && (
        <div className="ml-4 flex flex-col gap-1">
          {items.map((m) => (
            <PaletteItem key={m.componentId} manifest={m} stripVendorPrefix={vendorDisplayName} onAdd={onAddComponent} />
          ))}
        </div>
      )}
    </>
  );
}
