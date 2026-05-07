import type { NodeProps } from '@xyflow/react';
import { Handle, Position, useReactFlow } from '@xyflow/react';
import { useCallback, useMemo } from 'react';
import { Settings, Plug } from 'lucide-react';
import type { ComponentNodeData } from '@kineticflux/shared-dto/dist/components/component-node.dto';
import { InputTypeENUM } from '@kineticflux/shared-dto/dist/shared/enums';
import { useManifest } from '../Palette/useComponentManifests';
import { useAuthStore } from '@/auth/authStore';
import { handleColor } from './handleColors';
import { NodeInputForm } from './NodeInputForm';
import { emitAdvancedClick } from './advancedPanelBus';
import { AssistVertexButton } from './AssistVertexButton';
import { VertexRunButton } from './VertexRunButton';
import { useRunEventsContext } from '../runs/RunEventsContext';
import type { VertexStatus } from '../runs/runStatus';
import { useComponentAssistStore } from '@/stores/componentAssistStore';

const STATUS_BORDER: Record<VertexStatus, string> = {
  pending: 'border-zinc-300',
  building: 'border-yellow-500',
  built: 'border-green-500',
  failed: 'border-red-500',
  'failed-handled': 'border-orange-500',
  cancelled: 'border-red-900',
  skipped: 'border-zinc-400',
};

function UnknownNodeFallback({ id }: { id: string }) {
  return (
    <div className="rounded-md border-2 border-red-500 bg-card-bg p-2 text-xs text-red-600 dark:text-red-400" role="alert">
      <div className="font-semibold">Unknown component</div>
      <div className="font-mono text-[10px]">{id}</div>
    </div>
  );
}

function ComponentIcon({ name }: { name: string }) {
  void name;
  return <Plug size={14} />;
}

export function ComponentNode({
  id,
  data,
  selected,
}: NodeProps & { data: ComponentNodeData }) {
  const componentId = (data as ComponentNodeData).componentId;
  const manifest = useManifest(componentId);
  const { setNodes } = useReactFlow();
  const organizationId = useAuthStore(
    (s) => s.userPermissions.find((p) => p.organizationId !== null)?.organizationId ?? '',
  );
  const { vertexStatus } = useRunEventsContext();
  const status: VertexStatus = vertexStatus.get(id) ?? 'pending';

  const setInputValue = useCallback(
    (inputName: string, value: unknown) => {
      setNodes((nds) =>
        nds.map((n) =>
          n.id === id
            ? {
                ...n,
                data: { ...(n.data as ComponentNodeData), [inputName]: value } as ComponentNodeData,
              }
            : n,
        ),
      );
      // If the Assist popover is currently asking about THIS vertex, record
      // the field as user-edited so a returning proposal won't clobber it.
      // Reading the store imperatively (getState) avoids re-rendering this
      // component on every popover open/close.
      const assistStore = useComponentAssistStore.getState();
      if (assistStore.openVertexId === id) {
        assistStore.noteUserEdit(inputName);
      }
    },
    [id, setNodes],
  );

  const advancedCount = useMemo(
    () =>
      manifest?.inputs.filter(
        (i) => i.type !== InputTypeENUM.HANDLE && 'advanced' in i && i.advanced === true,
      ).length ?? 0,
    [manifest],
  );

  if (!manifest) return <UnknownNodeFallback id={componentId} />;

  const handleInputs = manifest.inputs.filter((i) => i.type === InputTypeENUM.HANDLE);
  const summaryAdvanced = advancedCount > 0 ? ` (${advancedCount} advanced)` : '';

  return (
    <div
      data-status={status}
      className={[
        'rounded-md border-2 bg-card-bg shadow-sm overflow-hidden w-72',
        STATUS_BORDER[status],
        selected ? 'ring-2 ring-indigo-300 dark:ring-indigo-800' : '',
      ].join(' ')}
    >
      <header className="flex items-center gap-2 px-2.5 py-2 bg-linear-to-r from-blue-50 to-card-bg dark:from-[#1E2A3A] dark:to-card-bg border-b border-border">
        <span className="w-5 h-5 bg-card-bg rounded flex items-center justify-center text-muted-fg">
          <ComponentIcon name={manifest.icon} />
        </span>
        <div className="flex-1 min-w-0">
          <div className="text-xs font-semibold leading-tight text-fg">{manifest.displayName}</div>
          <div className="text-[10px] text-muted-fg leading-tight">
            {manifest.category.toLowerCase()} · v{manifest.version}
          </div>
        </div>
        <AssistVertexButton vertexId={id} assistEnabled={manifest.assistEnabled} />
        <VertexRunButton vertexId={id} />
      </header>

      <NodeInputForm
        manifest={manifest}
        data={(data as Record<string, unknown>) ?? {}}
        organizationId={organizationId}
        onChange={setInputValue}
      />

      <div className="px-2.5 py-1 text-[10px] text-muted-fg flex justify-between border-b border-border">
        <span>{manifest.inputs.length} inputs{summaryAdvanced}</span>
        <span>→ {manifest.outputs.map((o) => o.name).join(', ') || '—'}</span>
      </div>
      {advancedCount > 0 && (
        <footer className="px-2 py-1.5 bg-muted flex gap-1.5">
          <button
            type="button"
            onClick={() => emitAdvancedClick(id)}
            aria-label="Open advanced panel"
            className="flex-1 inline-flex items-center justify-center gap-1 rounded border border-border bg-card-bg px-2 py-1 text-[11px] text-fg hover:bg-border"
          >
            <Settings size={11} /> Advanced
          </button>
        </footer>
      )}

      {handleInputs.map((i) => (
        <Handle
          key={i.name}
          id={i.name}
          type="target"
          position={Position.Left}
          style={{
            background: handleColor(i.accepts),
            width: 14,
            height: 14,
            border: '2px solid var(--color-card-bg)',
          }}
        />
      ))}
      {manifest.outputs.map((o) => (
        <Handle
          key={o.name}
          id={o.name}
          type="source"
          position={Position.Right}
          style={{
            background: handleColor(
              o.type === 'HANDLE' ? o.handleType : 'data',
            ),
            width: 14,
            height: 14,
            border: '2px solid var(--color-card-bg)',
          }}
        />
      ))}
    </div>
  );
}
