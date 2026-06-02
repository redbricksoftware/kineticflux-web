import { useState } from 'react';
import { useReactFlow } from '@xyflow/react';
import type { Node } from '@xyflow/react';
import { useTranslation } from 'react-i18next';
import type { FlowComponentDriftDTO, FlowComponentDriftRow } from '@kineticflux/shared-dto/components/component-drift.dto';
import type { ComponentNodeData } from '@kineticflux/shared-dto/components/component-node.dto';
import { AlertTriangle, X } from 'lucide-react';
import { applyUpgrade } from './applyUpgrade';
import { ChangelogEntryView } from './ChangelogEntryView';
import { useTranslatedManifests } from '../Palette/useTranslatedManifests';
import { IconButton, PrimaryButton, CancelButton } from '@/components/ui';

interface Props {
  drift: FlowComponentDriftDTO;
  initialVertexId?: string;
  onClose: () => void;
  /** Called when at least one upgrade was applied, so the parent can mark the flow dirty. */
  onUpgraded?: () => void;
}

export function UpdateComponentsModal({ drift, initialVertexId, onClose, onUpgraded }: Props) {
  const { t } = useTranslation('canvas');
  const [selectedId, setSelectedId] = useState<string | undefined>(
    initialVertexId ?? drift.drift[0]?.vertexId,
  );
  const [remaining, setRemaining] = useState<FlowComponentDriftRow[]>(drift.drift);
  const rf = useReactFlow<Node<ComponentNodeData>>();
  // useTranslatedManifests returns a Map<string, ComponentManifestDTO> directly
  const manifestsById = useTranslatedManifests();

  const selected = remaining.find((r) => r.vertexId === selectedId);

  function upgradeOne(row: FlowComponentDriftRow) {
    const live = manifestsById.get(row.componentId);
    if (!live) return;
    const node = rf.getNodes().find((n) => n.id === row.vertexId);
    if (!node) return;
    const { node: upgraded } = applyUpgrade(node as Node<ComponentNodeData>, live);
    rf.setNodes((nodes) => nodes.map((n) => (n.id === upgraded.id ? upgraded : n)));
    setRemaining((rs) => rs.filter((r) => r.vertexId !== row.vertexId));
    // Auto-select next remaining item
    setSelectedId((prev) => {
      const next = remaining.find((r) => r.vertexId !== row.vertexId);
      return prev === row.vertexId ? next?.vertexId : prev;
    });
    onUpgraded?.();
  }

  function upgradeAll() {
    for (const row of remaining) {
      const live = manifestsById.get(row.componentId);
      if (!live) continue;
      const node = rf.getNodes().find((n) => n.id === row.vertexId);
      if (!node) continue;
      const { node: upgraded } = applyUpgrade(node as Node<ComponentNodeData>, live);
      rf.setNodes((nodes) => nodes.map((n) => (n.id === upgraded.id ? upgraded : n)));
    }
    setRemaining([]);
    onUpgraded?.();
  }

  return (
    <div
      role="dialog"
      aria-label={t('updateComponents.title')}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50"
    >
      <div className="bg-card-bg w-[900px] max-h-[80vh] rounded-md shadow-xl flex flex-col">
        <header className="flex items-center justify-between p-4 border-b">
          <h2 className="text-lg font-semibold">{t('updateComponents.title')}</h2>
          <IconButton
            type="button"
            onClick={onClose}
            aria-label={t('updateComponents.close')}
          >
            <X size={16} />
          </IconButton>
        </header>

        {remaining.length === 0 ? (
          <div className="p-6 text-sm text-muted-fg">
            {t('updateComponents.allUpToDate')}
          </div>
        ) : (
          <div className="flex-1 grid grid-cols-[280px_1fr] overflow-hidden">
            <ul
              className="border-r overflow-y-auto"
              role="listbox"
              aria-label={t('updateComponents.outdatedList')}
            >
              {remaining.map((row) => (
                <li key={row.vertexId}>
                  {/* eslint-disable-next-line no-restricted-syntax -- aria-selected option inside role="listbox"; must remain native button to carry aria-selected (rule d) */}
                  <button
                    type="button"
                    onClick={() => setSelectedId(row.vertexId)}
                    aria-selected={selectedId === row.vertexId}
                    className={`w-full text-left p-3 hover:bg-muted ${
                      selectedId === row.vertexId ? 'bg-muted' : ''
                    }`}
                  >
                    <div className="font-medium text-sm">
                      {manifestsById.get(row.componentId)?.displayName ?? row.componentId}
                    </div>
                    <div className="text-xs text-muted-fg flex items-center gap-1">
                      {t('updateComponents.versionArrow', { from: row.stampedVersion, to: row.liveVersion })}
                      {row.hasBreaking && (
                        <AlertTriangle size={12} className="text-orange-500" />
                      )}
                    </div>
                  </button>
                </li>
              ))}
            </ul>

            <div className="overflow-y-auto p-4">
              {selected && (
                <>
                  <h3 className="text-base font-semibold mb-3">
                    {manifestsById.get(selected.componentId)?.displayName ?? selected.componentId}
                    {' '}— {t('updateComponents.versionArrow', { from: selected.stampedVersion, to: selected.liveVersion })}
                  </h3>
                  {selected.entries.map((e) => (
                    <ChangelogEntryView key={e.version} entry={e} />
                  ))}
                  <PrimaryButton
                    type="button"
                    onClick={() => upgradeOne(selected)}
                    className="mt-3"
                  >
                    {t('updateComponents.upgradeThis')}
                  </PrimaryButton>
                </>
              )}
            </div>
          </div>
        )}

        <footer className="flex items-center justify-end gap-2 p-3 border-t">
          <CancelButton
            type="button"
            onClick={onClose}
          >
            {t('updateComponents.cancel')}
          </CancelButton>
          <PrimaryButton
            type="button"
            onClick={upgradeAll}
            disabled={remaining.length === 0}
          >
            {t('updateComponents.upgradeAll')}
          </PrimaryButton>
        </footer>
      </div>
    </div>
  );
}
