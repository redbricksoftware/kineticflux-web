import type { NodeProps } from '@xyflow/react';
import { Handle, Position } from '@xyflow/react';
import { Play, Info, Plug } from 'lucide-react';
import {
  InputTypeENUM,
  type ComponentNodeData,
  type InputDefinitionDTO,
} from '@integrationbuilder/shared-dto';
import { useManifest } from '../Palette/useComponentManifests';
import { handleColor } from './handleColors';

const noop = () => {};

function UnknownNodeFallback({ id }: { id: string }) {
  return (
    <div className="rounded-md border-2 border-red-500 bg-white p-2 text-xs text-red-700" role="alert">
      <div className="font-semibold">Unknown component</div>
      <div className="font-mono text-[10px]">{id}</div>
    </div>
  );
}

function ComponentIcon({ name }: { name: string }) {
  // Spec C: lucide names only; everything else → Plug fallback.
  void name;
  return <Plug size={14} />;
}

export function ComponentNode({ data, selected }: NodeProps & { data: ComponentNodeData }) {
  const manifest = useManifest((data as ComponentNodeData).componentId);
  if (!manifest) return <UnknownNodeFallback id={(data as ComponentNodeData).componentId} />;

  const handleInputs = manifest.inputs.filter(
    (i): i is Extract<InputDefinitionDTO, { type: InputTypeENUM.HANDLE }> =>
      i.type === InputTypeENUM.HANDLE,
  );

  return (
    <div
      data-status="idle"
      className={[
        'rounded-md border-2 bg-white shadow-sm overflow-hidden w-60',
        selected ? 'border-indigo-500' : 'border-zinc-300',
      ].join(' ')}
    >
      <header className="flex items-center gap-2 px-2.5 py-2 bg-gradient-to-r from-blue-100 to-white border-b border-zinc-200">
        <span className="w-5 h-5 bg-white rounded flex items-center justify-center">
          <ComponentIcon name={manifest.icon} />
        </span>
        <div className="flex-1 min-w-0">
          <div className="text-xs font-semibold leading-tight">{manifest.displayName}</div>
          <div className="text-[10px] text-zinc-500 leading-tight">
            {manifest.category.toLowerCase()} · v{manifest.version}
          </div>
        </div>
      </header>
      <p className="px-2.5 py-1.5 text-[10px] text-zinc-700 border-b border-zinc-100">
        {manifest.description}
      </p>
      <div className="px-2.5 py-1 text-[10px] text-zinc-500 flex justify-between border-b border-zinc-100">
        <span>{manifest.inputs.length} inputs</span>
        <span>→ {manifest.outputs.map((o) => o.name).join(', ') || '—'}</span>
      </div>
      <footer className="px-2 py-1.5 bg-zinc-50 flex gap-1.5">
        <button
          type="button" onClick={noop} aria-label="Run component"
          className="flex-1 inline-flex items-center justify-center gap-1 rounded border border-zinc-300 bg-white px-2 py-1 text-[11px]"
        >
          <Play size={11} /> Run
        </button>
        <button
          type="button" onClick={noop} aria-label="View component details"
          className="flex-1 inline-flex items-center justify-center gap-1 rounded border border-zinc-300 bg-white px-2 py-1 text-[11px]"
        >
          <Info size={11} /> Details
        </button>
      </footer>

      {handleInputs.map((i) => (
        <Handle
          key={i.name} id={i.name} type="target" position={Position.Left}
          style={{ background: handleColor(i.accepts) }}
        />
      ))}
      {manifest.outputs.map((o) => (
        <Handle
          key={o.name} id={o.name} type="source" position={Position.Right}
          style={{ background: o.type === 'HANDLE' ? handleColor(o.handleType) : undefined }}
        />
      ))}
    </div>
  );
}
