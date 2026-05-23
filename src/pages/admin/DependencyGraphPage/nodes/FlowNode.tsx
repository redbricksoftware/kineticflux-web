import { Handle, Position, type NodeProps } from '@xyflow/react';
import { useTranslation } from 'react-i18next';

export function FlowNode({ data }: NodeProps) {
  const { t } = useTranslation('admin');
  const name = typeof data?.name === 'string' && data.name.length > 0 ? data.name : null;
  const id = typeof data?.id === 'string' ? data.id : '';
  const isDeleted = name === null;
  return (
    <div className="rounded-md border border-blue-300 bg-blue-50 px-3 py-2 shadow-sm">
      <div className="text-[10px] font-medium uppercase tracking-wide text-blue-700">
        {t('dependencyGraph.nodeLabels.flow')}
      </div>
      {isDeleted ? (
        <div
          className="truncate text-sm italic text-gray-400"
          style={{ maxWidth: 160 }}
          title={t('dependencyGraph.nodeLabels.deletedTargetHint')}
        >
          {t('dependencyGraph.nodeLabels.deletedTarget')}
        </div>
      ) : (
        <div
          className="truncate text-sm font-semibold text-gray-900"
          style={{ maxWidth: 160 }}
          title={id}
        >
          {name}
        </div>
      )}
      <Handle type="target" position={Position.Left} isConnectable={false} className="!bg-blue-400" />
      <Handle type="source" position={Position.Right} isConnectable={false} className="!bg-blue-400" />
    </div>
  );
}
