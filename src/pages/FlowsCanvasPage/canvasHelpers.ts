import type { DragEvent } from 'react';
import type { Connection, Edge, Node, ReactFlowInstance } from '@xyflow/react';
import type { ComponentNodeData } from '@kineticflux/shared-dto/dist/components/component-node.dto';
import type { ComponentManifestDTO } from '@kineticflux/shared-dto/dist/components/component.dto';
import { COMPONENT_NODE_TYPE } from '@kineticflux/shared-dto/dist/components/component-node.dto';
import { InputTypeENUM } from '@kineticflux/shared-dto/dist/shared/enums';

export function buildIsValidConnection(
  nodes: ReadonlyArray<{ id: string; type?: string; data: unknown }>,
  manifestsById: ReadonlyMap<string, ComponentManifestDTO>,
): (c: Connection | Edge) => boolean {
  return (c) => {
    const src = nodes.find((n) => n.id === c.source);
    const tgt = nodes.find((n) => n.id === c.target);
    if (!src || !tgt) return false;
    if (src.type !== COMPONENT_NODE_TYPE || tgt.type !== COMPONENT_NODE_TYPE) return true;

    const srcM = manifestsById.get((src.data as ComponentNodeData).componentId);
    const tgtM = manifestsById.get((tgt.data as ComponentNodeData).componentId);
    const sourceHandle = 'sourceHandle' in c ? (c.sourceHandle ?? null) : null;
    const targetHandle = 'targetHandle' in c ? (c.targetHandle ?? null) : null;
    const out = srcM?.outputs.find((o) => o.name === sourceHandle);
    const inp = tgtM?.inputs.find((i) => i.name === targetHandle);
    if (!out || !inp || inp.type !== InputTypeENUM.HANDLE) return false;
    if (out.type !== 'HANDLE') return false;

    const accepts = Array.isArray(inp.accepts) ? inp.accepts : [inp.accepts];
    return accepts.includes(out.handleType);
  };
}

interface DropDeps {
  rfInstance: Pick<ReactFlowInstance, 'screenToFlowPosition'> | null;
  setNodes: (updater: (nds: Node[]) => Node[]) => void;
  setDirty: (v: boolean) => void;
}

export function buildOnDrop(deps: DropDeps): (e: DragEvent<HTMLDivElement>) => void {
  return (e) => {
    e.preventDefault();
    const componentId = e.dataTransfer.getData('application/x-ib-component');
    if (!componentId || !deps.rfInstance) return;
    const position = deps.rfInstance.screenToFlowPosition({ x: e.clientX, y: e.clientY });
    const newNode: Node = {
      id: crypto.randomUUID(),
      type: COMPONENT_NODE_TYPE,
      position,
      data: { componentId } satisfies ComponentNodeData,
    };
    deps.setNodes((nds) => nds.concat(newNode));
    deps.setDirty(true);
  };
}

export function onDragOver(e: DragEvent<HTMLDivElement>): void {
  e.preventDefault();
  e.dataTransfer.dropEffect = 'move';
}
