import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { X } from 'lucide-react';
import { EdgeKindENUM } from '@kineticflux/shared-dto/enums/edgeKind.enum';
import { NodeTypeENUM } from '@kineticflux/shared-dto/enums/nodeType.enum';
import { IconButton, SecondaryButton } from '@/components/ui';
import { messageFor } from '@/lib/httpError';
import { useOutboundEdges } from '@/api/dependency-graph/useOutboundEdges';

interface DependenciesPaneProps {
  orgId: string;
  flowId: string;
  onClose?: () => void;
}

function truncateId(id: string): string {
  if (id.length <= 12) return id;
  return `${id.slice(0, 8)}…`;
}

export function DependenciesPane({ orgId, flowId, onClose }: DependenciesPaneProps) {
  const { t } = useTranslation('admin');
  const { data, isLoading, isError, error, refetch } = useOutboundEdges(orgId, NodeTypeENUM.FLOW, flowId);
  const edges = data?.edges ?? [];
  const nodeNames = data?.nodeNames ?? {};

  const connectorInstances = edges.filter(
    (e) => e.edgeKind === EdgeKindENUM.FLOW_USES_CONNECTOR_INSTANCE,
  );
  const secretRefs = edges.filter(
    (e) => e.edgeKind === EdgeKindENUM.FLOW_USES_SECRET_REF,
  );

  return (
    <section className="p-3" aria-label={t('dependencyGraph.perFlowPane.title')}>
      <div className="mb-2 flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">{t('dependencyGraph.perFlowPane.title')}</h3>
        {onClose && (
          <IconButton
            type="button"
            onClick={onClose}
            aria-label={t('dependencyGraph.perFlowPane.close')}
          >
            <X size={14} />
          </IconButton>
        )}
      </div>
      {isLoading ? (
        <span className="text-sm text-gray-500" aria-busy="true">
          {t('dependencyGraph.perFlowPane.loading')}
        </span>
      ) : isError && !data ? (
        <div role="alert" className="flex flex-col items-start gap-2 text-sm text-destructive">
          <p>{t('dependencyGraph.perFlowPane.failed')} {messageFor(error, t)}</p>
          <SecondaryButton type="button" onClick={() => void refetch()}>{t('common:actions.retry')}</SecondaryButton>
        </div>
      ) : edges.length === 0 ? (
        <p className="text-sm text-gray-500">{t('dependencyGraph.perFlowPane.empty')}</p>
      ) : (
        <>
          {connectorInstances.length > 0 && (
            <details className="mb-2" open>
              <summary className="text-xs uppercase tracking-wide text-gray-500 cursor-pointer">
                {t('dependencyGraph.perFlowPane.groupConnectorInstances')}
              </summary>
              <ul className="mt-1 space-y-1">
                {connectorInstances.map((e) => (
                  <li key={e.flowDependencyEdgeId}>
                    <Link
                      className="text-sm text-blue-600 hover:underline"
                      to={`/organizations/${orgId}/settings/connectors`}
                    >
                      {nodeNames[e.targetId] ?? truncateId(e.targetId)}
                    </Link>
                  </li>
                ))}
              </ul>
            </details>
          )}
          {secretRefs.length > 0 && (
            <details className="mb-2" open>
              <summary className="text-xs uppercase tracking-wide text-gray-500 cursor-pointer">
                {t('dependencyGraph.perFlowPane.groupSecretRefs')}
              </summary>
              <ul className="mt-1 space-y-1">
                {secretRefs.map((e) => (
                  <li key={e.flowDependencyEdgeId}>
                    <Link
                      className="text-sm text-blue-600 hover:underline"
                      to="/secrets"
                    >
                      {nodeNames[e.targetId] ?? truncateId(e.targetId)}
                    </Link>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </>
      )}
    </section>
  );
}
