import { Handle, Position, type NodeProps } from '@xyflow/react';
import { useTranslation } from 'react-i18next';

export function SecretRefNode({ data }: NodeProps) {
  const { t } = useTranslation('admin');
  const label = typeof data?.label === 'string' ? data.label : '';
  return (
    <div className="rounded-md border border-red-300 bg-red-50 px-3 py-2 shadow-sm">
      <div className="text-[10px] font-medium uppercase tracking-wide text-red-700">
        {t('dependencyGraph.nodeLabels.secretRef')}
      </div>
      <div className="truncate text-sm font-semibold text-gray-900" style={{ maxWidth: 160 }}>
        {label}
      </div>
      <Handle type="target" position={Position.Left} isConnectable={false} className="!bg-red-400" />
      <Handle type="source" position={Position.Right} isConnectable={false} className="!bg-red-400" />
    </div>
  );
}
