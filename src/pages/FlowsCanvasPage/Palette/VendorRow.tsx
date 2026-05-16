import { createElement } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { ComponentManifestDTO } from '@kineticflux/shared-dto/dist/components/component.dto';
import { resolveIcon } from '@/lib/resolveIcon';
import { PaletteItem } from './PaletteItem';

interface Props {
  vendor: string;
  vendorDisplayName: string;
  vendorIcon: string;
  children: ReadonlyArray<ComponentManifestDTO>;
  collapsed: boolean;
  onToggle: () => void;
}

export function VendorRow({
  vendorDisplayName,
  vendorIcon,
  children,
  collapsed,
  onToggle,
}: Props) {
  const { t } = useTranslation('canvas');
  const iconCmp = resolveIcon(vendorIcon);
  const aria = collapsed
    ? t('palette.vendor.expandAria', { vendor: vendorDisplayName })
    : t('palette.vendor.collapseAria', { vendor: vendorDisplayName });

  return (
    <>
      <button
        type="button"
        onClick={onToggle}
        aria-label={aria}
        className="flex w-full items-center gap-2 rounded border border-zinc-200 bg-white px-2 py-1.5 text-xs hover:border-zinc-400 hover:shadow-sm"
      >
        <span className="shrink-0 text-zinc-500" aria-hidden="true">
          {iconCmp
            ? createElement(iconCmp, { size: 16 })
            : <span className="inline-block h-4 w-4" />}
        </span>
        <span className="font-medium leading-tight text-left flex-1">{vendorDisplayName}</span>
        <span className="text-[10px] text-zinc-400 font-normal">({children.length})</span>
        {createElement(collapsed ? ChevronRight : ChevronDown, {
          size: 14,
          className: 'text-zinc-400 shrink-0',
        })}
      </button>
      {!collapsed && (
        <div className="ml-4 flex flex-col gap-1">
          {children.map((m) => (
            <PaletteItem key={m.componentId} manifest={m} stripVendorPrefix={vendorDisplayName} />
          ))}
        </div>
      )}
    </>
  );
}
