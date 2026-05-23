import { useTranslation } from 'react-i18next';
import { NodeTypeENUM } from '@kineticflux/shared-dto/dist/shared/enums/nodeType.enum';

interface FilterPanelProps {
  value: NodeTypeENUM[];
  onChange: (next: NodeTypeENUM[]) => void;
}

export function FilterPanel({ value, onChange }: FilterPanelProps) {
  const { t } = useTranslation('admin');

  const toggle = (kind: NodeTypeENUM) => {
    if (value.includes(kind)) {
      onChange(value.filter((k) => k !== kind));
    } else {
      onChange([...value, kind]);
    }
  };

  return (
    <section aria-label={t('dependencyGraph.filters.nodeType')} className="border-b p-3">
      <h2 className="mb-2 text-xs font-medium uppercase tracking-wide text-gray-500">
        {t('dependencyGraph.filters.nodeType')}
      </h2>
      <label className="flex cursor-pointer items-center gap-2 py-1 text-sm">
        <input
          type="checkbox"
          checked={value.includes(NodeTypeENUM.FLOW)}
          onChange={() => toggle(NodeTypeENUM.FLOW)}
        />
        {t('dependencyGraph.filters.flow')}
      </label>
      <label className="flex cursor-pointer items-center gap-2 py-1 text-sm">
        <input
          type="checkbox"
          checked={value.includes(NodeTypeENUM.CONNECTOR_INSTANCE)}
          onChange={() => toggle(NodeTypeENUM.CONNECTOR_INSTANCE)}
        />
        {t('dependencyGraph.filters.connectorInstance')}
      </label>
      <label className="flex cursor-pointer items-center gap-2 py-1 text-sm">
        <input
          type="checkbox"
          checked={value.includes(NodeTypeENUM.SECRET_REF)}
          onChange={() => toggle(NodeTypeENUM.SECRET_REF)}
        />
        {t('dependencyGraph.filters.secretRef')}
      </label>
    </section>
  );
}
