import { useMemo, useState } from 'react';
import { useEdges, useNodeId } from '@xyflow/react';
import type { DataMapperConfigDTO } from '@kineticflux/shared-dto/dist/components/data-mapper/data-mapper-config.dto';
import { DataMapperModal } from '../../data-mapper/DataMapperModal';
import { DataMapperNodeBody } from '../../data-mapper/nodes/DataMapperNodeBody';
import { EMPTY_DATA_MAPPER_CONFIG } from '../../data-mapper/defaults';

interface Props {
  value: DataMapperConfigDTO | undefined;
  onChange: (v: DataMapperConfigDTO) => void;
}

export function DataMapperConfigInput({ value, onChange }: Props) {
  const [open, setOpen] = useState(false);
  const config = value ?? EMPTY_DATA_MAPPER_CONFIG;
  const nodeId = useNodeId();
  const edges = useEdges();

  // Find the edge wired into this Data Mapper's `source` input so the modal
  // can offer a "Use upstream" affordance (spec §4.4) when source.kind isn't
  // already upstream.
  const wiredUpstream = useMemo(() => {
    if (!nodeId) return null;
    const edge = edges.find((e) => e.target === nodeId && e.targetHandle === 'source');
    if (!edge || !edge.source || typeof edge.sourceHandle !== 'string') return null;
    return { vertexId: edge.source, outputName: edge.sourceHandle };
  }, [edges, nodeId]);

  return (
    <>
      <DataMapperNodeBody config={config} onOpen={() => setOpen(true)} />
      {open && (
        <DataMapperModal
          open={open}
          onOpenChange={setOpen}
          initial={config}
          onSave={onChange}
          wiredUpstream={wiredUpstream}
        />
      )}
    </>
  );
}
