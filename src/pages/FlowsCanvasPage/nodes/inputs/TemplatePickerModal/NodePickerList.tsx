import { useTranslation } from 'react-i18next';

interface UpstreamNode {
  id: string;
  displayName: string;
}

interface Props {
  nodes: UpstreamNode[];
  selectedNodeId: string | null;
  onSelect: (nodeId: string) => void;
}

export function NodePickerList({ nodes, selectedNodeId, onSelect }: Props) {
  const { t } = useTranslation('template-picker');

  if (nodes.length === 0) {
    return (
      <p className="px-3 py-4 text-[11px] text-muted-fg italic">
        {t('no_upstream_nodes')}
      </p>
    );
  }

  return (
    <ul className="flex flex-col gap-0.5 py-1" role="listbox" aria-label={t('upstream_nodes_label')}>
      {nodes.map((node) => (
        <li key={node.id} role="option" aria-selected={node.id === selectedNodeId}>
          <button
            type="button"
            onClick={() => onSelect(node.id)}
            className={[
              'w-full rounded px-3 py-1.5 text-left text-[11px] transition-colors',
              node.id === selectedNodeId
                ? 'bg-indigo-100 dark:bg-indigo-900/40 text-indigo-700 dark:text-indigo-300 font-medium'
                : 'text-fg hover:bg-muted',
            ].join(' ')}
          >
            {node.displayName}
          </button>
        </li>
      ))}
    </ul>
  );
}
