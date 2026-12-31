import { Handle, Position, type NodeProps } from '@xyflow/react';
import { useTranslation } from 'react-i18next';

export function ConnectorInstanceNode({ data, selected }: NodeProps) {
  const { t } = useTranslation('admin');
  const name = typeof data?.name === 'string' && data.name.length > 0 ? data.name : null;
  const id = typeof data?.id === 'string' ? data.id : '';
  const isDeleted = name === null;
  return (
    <div
      className={`rounded-md border border-amber-300 bg-amber-50 px-3 py-2 shadow-sm dark:border-amber-700/70 dark:bg-amber-950/70 ${selected ? 'ring-2 ring-primary ring-offset-1 ring-offset-bg' : ''}`}
    >
      <div className="text-[10px] font-medium uppercase tracking-wide text-amber-700 dark:text-amber-300">
        {t('dependencyGraph.nodeLabels.connectorInstance')}
      </div>
      {isDeleted ? (
        <div
          className="truncate text-sm italic text-gray-400 dark:text-gray-400"
          style={{ maxWidth: 160 }}
          title={t('dependencyGraph.nodeLabels.deletedTargetHint')}
        >
          {t('dependencyGraph.nodeLabels.deletedTarget')}
        </div>
      ) : (
        <div
          className="truncate text-sm font-semibold text-gray-900 dark:text-gray-100"
          style={{ maxWidth: 160 }}
          title={id}
        >
          {name}
        </div>
      )}
      <Handle type="target" position={Position.Left} isConnectable={false} className="!bg-amber-400" />
      <Handle type="source" position={Position.Right} isConnectable={false} className="!bg-amber-400" />
    </div>
  );
}
