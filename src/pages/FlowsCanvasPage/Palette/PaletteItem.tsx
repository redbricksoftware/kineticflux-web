import { createElement, type DragEvent } from 'react';
import type { ComponentManifestDTO } from '@kineticflux/shared-dto/dist/components/component.dto';
import { resolveIcon } from '@/lib/resolveIcon';

interface Props {
  manifest: ComponentManifestDTO;
  /** When set and `manifest.displayName.startsWith(stripVendorPrefix + ' ')`,
   *  the rendered label slices off the prefix. Drag payload is unchanged. */
  stripVendorPrefix?: string;
}

export function PaletteItem({ manifest, stripVendorPrefix }: Props) {
  const visibleLabel =
    stripVendorPrefix && manifest.displayName.startsWith(stripVendorPrefix + ' ')
      ? manifest.displayName.slice(stripVendorPrefix.length + 1)
      : manifest.displayName;

  const onDragStart = (e: DragEvent<HTMLButtonElement>) => {
    e.dataTransfer.setData('application/x-ib-component', manifest.componentId);
    e.dataTransfer.effectAllowed = 'move';
  };

  const iconCmp = resolveIcon(manifest.icon);

  return (
    <button
      type="button"
      draggable
      onDragStart={onDragStart}
      className="flex w-full items-start gap-2 rounded border border-zinc-200 bg-white px-2 py-1.5 text-xs hover:border-zinc-400 hover:shadow-sm"
      data-component-id={manifest.componentId}
    >
      <span className="mt-0.5 shrink-0 text-zinc-500" aria-hidden="true">
        {iconCmp
          ? createElement(iconCmp, { size: 16 })
          : <span className="inline-block h-4 w-4" />}
      </span>
      <span className="flex flex-col text-left">
        <span className="font-medium leading-tight">{visibleLabel}</span>
        {manifest.description && (
          <span className="mt-0.5 text-[10px] text-zinc-400 line-clamp-2 leading-snug">
            {manifest.description}
          </span>
        )}
      </span>
    </button>
  );
}
