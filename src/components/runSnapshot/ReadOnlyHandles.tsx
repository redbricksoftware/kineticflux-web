import { Handle, Position } from '@xyflow/react';

interface Port {
  name: string;
  advanced?: boolean;
  noHandle?: boolean;
}
interface Props {
  manifest: { inputs: readonly object[]; outputs: readonly object[] };
  /** The step as it is in the graph. */
  data: object;
}

/**
 * Every handle that an edge of the snapshot can be attached to: xyflow does not draw
 * an edge whose handle is missing. The fields of a flow's input trigger and return
 * are handles too, as on the canvas (ComponentNode).
 */
export function ReadOnlyHandles({ manifest, data }: Props) {
  const { __inputs = [], __fields = [] } = data as { __inputs?: Port[]; __fields?: Port[] };
  const names = (ports: Port[]) => [...new Set(ports.map((p) => p.name))].filter(Boolean);
  const inputs = names([...(manifest.inputs as Port[]).filter((i) => !i.advanced && !i.noHandle), ...__fields]);
  const outputs = names([...(manifest.outputs as Port[]), ...__inputs]);
  return (
    <>
      {inputs.map((name) => (
        <Handle key={name} id={name} type="target" position={Position.Left} style={{ opacity: 0.6 }} />
      ))}
      {outputs.map((name, i) => (
        <Handle
          key={name}
          id={name}
          type="source"
          position={Position.Right}
          style={{ opacity: 0.6, top: `${((i + 1) / (outputs.length + 1)) * 100}%` }}
        />
      ))}
    </>
  );
}
