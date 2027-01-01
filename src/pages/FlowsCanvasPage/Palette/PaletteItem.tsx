import React, { createElement, type DragEvent } from 'react';
import { Plug2, Webhook } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { ComponentManifestDTO } from '@kineticflux/shared-dto/components/component.dto';
import { resolveIcon } from '@/lib/resolveIcon';

interface Props {
  manifest: ComponentManifestDTO;
  /** When set and `manifest.displayName.startsWith(stripVendorPrefix + ' ')`,
   *  the rendered label slices off the prefix. Drag payload is unchanged. */
  stripVendorPrefix?: string;
  /**
   * WEB-XUX-004: keyboard/click equivalent of the drag-and-drop add path —
   * drag was previously the ONLY way to place a component, leaving
   * keyboard/AT users with no way to author a flow. A native <button> already
   * fires `click` on Enter/Space, so wiring onClick alone makes the tile
   * fully keyboard-operable (Tab to focus, Enter/Space to activate).
   */
  onAdd?: (componentId: string) => void;
}

export const PaletteItem = React.memo(function PaletteItem({ manifest, stripVendorPrefix, onAdd }: Props) {
  const { t } = useTranslation('canvas');
  const visibleLabel =
    stripVendorPrefix && manifest.displayName.startsWith(stripVendorPrefix + ' ')
      ? manifest.displayName.slice(stripVendorPrefix.length + 1)
      : manifest.displayName;

  const onDragStart = (e: DragEvent<HTMLButtonElement>) => {
    e.dataTransfer.setData('application/x-ib-component', manifest.componentId);
    e.dataTransfer.effectAllowed = 'move';
  };

  const iconCmp = resolveIcon(manifest.icon) ?? (manifest.category?.toUpperCase() === 'TRIGGER' ? Webhook : Plug2);

  return (
    // eslint-disable-next-line no-restricted-syntax -- drag source with draggable/onDragStart xyflow wiring; intent buttons cannot carry DnD attributes
    <button
      type="button"
      draggable
      onDragStart={onDragStart}
      onClick={onAdd ? () => onAdd(manifest.componentId) : undefined}
      aria-label={onAdd ? t('palette.item.addAriaLabel', { name: visibleLabel }) : undefined}
      className="flex w-full items-start gap-2 rounded border border-border bg-card-bg text-fg px-2 py-1.5 text-xs hover:border-ring hover:shadow-sm"
      data-component-id={manifest.componentId}
    >
      <span className="mt-0.5 shrink-0 text-muted-fg" aria-hidden="true">
        {createElement(iconCmp, { size: 16 })}
      </span>
      <span className="flex flex-col text-left">
        <span className="font-medium leading-tight">{visibleLabel}</span>
        {manifest.description && (
          <span className="mt-0.5 text-[10px] text-muted-fg line-clamp-2 leading-snug">
            {manifest.description}
          </span>
        )}
      </span>
    </button>
  );
});
