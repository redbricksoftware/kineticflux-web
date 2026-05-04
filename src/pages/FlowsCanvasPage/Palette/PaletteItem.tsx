import type { DragEvent } from 'react';
import type { ComponentManifestDTO } from '@kineticflux/shared-dto/dist/components/component.dto';

interface Props {
  manifest: ComponentManifestDTO;
}

export function PaletteItem({ manifest }: Props) {
  const onDragStart = (e: DragEvent<HTMLButtonElement>) => {
    e.dataTransfer.setData('application/x-ib-component', manifest.componentId);
    e.dataTransfer.effectAllowed = 'move';
  };
  return (
    <button
      type="button"
      draggable
      onDragStart={onDragStart}
      className="w-full text-left rounded border border-zinc-200 bg-white px-2 py-1.5 text-xs hover:border-zinc-400 hover:shadow-sm"
      data-component-id={manifest.componentId}
    >
      <span className="block font-medium">{manifest.displayName}</span>
      <span className="block text-[10px] text-zinc-500">{manifest.componentId}</span>
    </button>
  );
}
