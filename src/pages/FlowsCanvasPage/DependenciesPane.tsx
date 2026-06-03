import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { EdgeKindENUM } from '@kineticflux/shared-dto/enums/edgeKind.enum';
import { NodeTypeENUM } from '@kineticflux/shared-dto/enums/nodeType.enum';
import { useOutboundEdges } from '@/api/dependency-graph/useOutboundEdges';

interface DependenciesPaneProps {
  orgId: string;
  flowId: string;
}

function truncateId(id: string): string {
  if (id.length <= 12) return id;
  return `${id.slice(0, 8)}…`;
}

export function DependenciesPane({ orgId, flowId }: DependenciesPaneProps) {
  const { t } = useTranslation('admin');
  const { data, isLoading } = useOutboundEdges(orgId, NodeTypeENUM.FLOW, flowId);
  const edges = data?.edges ?? [];
  const nodeNames = data?.nodeNames ?? {};

  const connectorInstances = edges.filter(
    (e) => e.edgeKind === EdgeKindENUM.FLOW_USES_CONNECTOR_INSTANCE,
  );
  const secretRefs = edges.filter(
    (e) => e.edgeKind === EdgeKindENUM.FLOW_USES_SECRET_REF,
  );

  if (isLoading) {
    return (
      <section className="p-3 text-sm text-gray-500" aria-label={t('dependencyGraph.perFlowPane.title')}>
        <span aria-busy="true">{t('dependencyGraph.perFlowPane.loading')}</span>
      </section>
    );
  }

  if (edges.length === 0) {
    return (
      <section className="p-3" aria-label={t('dependencyGraph.perFlowPane.title')}>
        <h3 className="text-sm font-semibold mb-2">{t('dependencyGraph.perFlowPane.title')}</h3>
        <p className="text-sm text-gray-500">{t('dependencyGraph.perFlowPane.empty')}</p>
      </section>
    );
  }

  return (
    <section className="p-3" aria-label={t('dependencyGraph.perFlowPane.title')}>
      <h3 className="text-sm font-semibold mb-2">{t('dependencyGraph.perFlowPane.title')}</h3>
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
    </section>
  );
}
