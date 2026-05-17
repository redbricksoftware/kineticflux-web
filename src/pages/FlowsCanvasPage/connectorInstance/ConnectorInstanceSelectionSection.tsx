import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import type { ConnectorInstanceRowDTO } from '@/api/connectors';

export interface ConnectorInstanceVertex {
  nodeId: string;
  label: string;
  currentInstanceId: string;
}

interface ConnectorInstanceSelectionSectionProps {
  vendor: string;
  vertices: ReadonlyArray<ConnectorInstanceVertex>;
  availableInstances: ReadonlyArray<ConnectorInstanceRowDTO>;
  instancesLoading: boolean;
  readOnly: boolean;
  onAssignAll: (vendor: string, connectorInstanceId: string) => void;
  onAssignVertex: (vendor: string, nodeId: string, connectorInstanceId: string) => void;
}

function getConnectorLabel(vendor: string): string {
  return vendor
    .split(/[_\-\s]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

export function ConnectorInstanceSelectionSection({
  vendor,
  vertices,
  availableInstances,
  instancesLoading,
  readOnly,
  onAssignAll,
  onAssignVertex,
}: ConnectorInstanceSelectionSectionProps) {
  const { t } = useTranslation(['canvas', 'settings']);
  const usable = availableInstances.filter((i) => i.enabled);
  const multiVertex = vertices.length > 1;
  // Heuristic when not splitting: the assignment is whatever the first vertex
  // points at. The slide-out keeps everything in sync via onAssignAll.
  const currentSelection = vertices[0]?.currentInstanceId ?? '';

  return (
    <section className="rounded-md border border-border bg-background">
      <div className="border-b border-border px-3 py-2">
        <h3 className="text-sm font-medium">{getConnectorLabel(vendor)}</h3>
        <p className="text-[11px] text-muted-fg">
          {t('canvas:auth.nodeCount', { count: vertices.length })}
        </p>
      </div>
      <div className="space-y-2 p-2">
        {instancesLoading && (
          <p className="text-[11px] text-muted-fg">{t('canvas:auth.instances.loading')}</p>
        )}

        {!instancesLoading && usable.length === 0 && (
          <div className="space-y-1">
            <p className="text-[11px] text-muted-fg">{t('canvas:auth.instances.emptyHint')}</p>
            <Link
              to="/settings/connectors"
              target="_blank"
              rel="noreferrer"
              className="text-[11px] font-medium underline"
            >
              {t('canvas:auth.instances.manageLink')}
            </Link>
          </div>
        )}

        {!instancesLoading && usable.length > 0 && !multiVertex && (
          <label className="block space-y-1">
            <span className="text-[11px] text-muted-fg">{t('canvas:auth.instances.connectionLabel')}</span>
            <select
              aria-label={t('canvas:auth.instances.connectionLabel')}
              className="w-full rounded border border-input bg-background px-2 py-1 text-xs"
              value={currentSelection}
              disabled={readOnly}
              onChange={(e) => onAssignAll(vendor, e.target.value)}
            >
              <option value="">{t('canvas:auth.instances.pickPrompt')}</option>
              {usable.map((inst) => (
                <option key={inst.connectorInstanceId} value={inst.connectorInstanceId}>
                  {inst.name}
                </option>
              ))}
            </select>
          </label>
        )}

        {!instancesLoading && usable.length > 0 && multiVertex && (
          <div className="space-y-2">
            <p className="text-[11px] uppercase tracking-wide text-muted-fg">
              {t('canvas:auth.nodeAssignment')}
            </p>
            {vertices.map((v) => (
              <div key={v.nodeId} className="flex items-center gap-2">
                <label htmlFor={`ci-${v.nodeId}`} className="flex-1 text-xs text-fg truncate">
                  {v.label}
                </label>
                <select
                  id={`ci-${v.nodeId}`}
                  className="rounded border border-input bg-background px-2 py-1 text-xs"
                  value={v.currentInstanceId}
                  disabled={readOnly}
                  onChange={(e) => onAssignVertex(vendor, v.nodeId, e.target.value)}
                >
                  <option value="">—</option>
                  {usable.map((inst) => (
                    <option key={inst.connectorInstanceId} value={inst.connectorInstanceId}>
                      {inst.name}
                    </option>
                  ))}
                </select>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
