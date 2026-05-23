import { Handle, Position, type NodeProps } from '@xyflow/react';
import { useTranslation } from 'react-i18next';

function truncateId(id: string): string {
  if (id.length <= 12) return id;
  return `${id.slice(0, 8)}…`;
}

export function FlowNode({ data }: NodeProps) {
  const { t } = useTranslation('admin');
  const name = typeof data?.name === 'string' && data.name.length > 0 ? data.name : null;
  const id = typeof data?.id === 'string' ? data.id : '';
  const display = name ?? truncateId(id);
  return (
    <div className="rounded-md border border-blue-300 bg-blue-50 px-3 py-2 shadow-sm">
      <div className="text-[10px] font-medium uppercase tracking-wide text-blue-700">
        {t('dependencyGraph.nodeLabels.flow')}
      </div>
      <div
        className="truncate text-sm font-semibold text-gray-900"
        style={{ maxWidth: 160 }}
        title={id}
      >
        {display}
      </div>
      <Handle type="target" position={Position.Left} isConnectable={false} className="!bg-blue-400" />
      <Handle type="source" position={Position.Right} isConnectable={false} className="!bg-blue-400" />
    </div>
  );
}
