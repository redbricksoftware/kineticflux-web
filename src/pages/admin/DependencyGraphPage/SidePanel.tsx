import { useTranslation } from 'react-i18next';
import { NodeTypeENUM } from '@kineticflux/shared-dto/enums/nodeType.enum';
import { AppLink } from '@/components/ui';
import { useInboundEdges } from '@/api/dependency-graph/useInboundEdges';
import { useOutboundEdges } from '@/api/dependency-graph/useOutboundEdges';
import type { FlowDependencyEdge } from '@/api/dependency-graph/index';

interface SelectedNode {
  id: string;
  type: NodeTypeENUM;
  name?: string | null;
}

interface SidePanelProps {
  orgId: string;
  selected: SelectedNode | null;
}

function truncateId(id: string): string {
  if (id.length <= 12) return id;
  return `${id.slice(0, 8)}…`;
}

/**
 * Returns the deep-link path for a given node type + id within the org.
 *
 * Route inventory (from routes.tsx):
 *   FLOW               → /flows/:id          (org-contextual, no orgId in path)
 *   CONNECTOR_INSTANCE → /organizations/:orgId/settings/connectors
 *                        (no per-instance deep link exists yet; links to connectors list)
 *   SECRET_REF         → /secrets            (org-contextual, no orgId in path)
 */
function deepLinkFor(orgId: string, type: NodeTypeENUM, id: string): string {
  switch (type) {
    case NodeTypeENUM.FLOW:
      return `/flows/${id}`;
    case NodeTypeENUM.CONNECTOR_INSTANCE:
      // No per-instance page yet — link to org connectors settings
      void id;
      return `/organizations/${orgId}/settings/connectors`;
    case NodeTypeENUM.SECRET_REF:
      // Secrets page is org-contextual without orgId in path
      void id;
      return `/secrets`;
  }
}

function EdgeList({
  edges,
  orgId,
  emptyLabel,
  nameOf,
}: {
  edges: FlowDependencyEdge[];
  orgId: string;
  emptyLabel: string;
  nameOf: (id: string) => string;
}) {
  if (edges.length === 0) {
    return <p className="text-gray-400 text-sm">{emptyLabel}</p>;
  }
  return (
    <ul className="space-y-1">
      {edges.map((e) => (
        <li key={e.flowDependencyEdgeId}>
          <AppLink
            className="text-blue-600 hover:underline text-sm truncate block max-w-full"
            href={deepLinkFor(orgId, e.sourceType as NodeTypeENUM, e.sourceId)}
          >
            {nameOf(e.sourceId)}
          </AppLink>
        </li>
      ))}
    </ul>
  );
}

function OutboundList({
  edges,
  orgId,
  emptyLabel,
  nameOf,
}: {
  edges: FlowDependencyEdge[];
  orgId: string;
  emptyLabel: string;
  nameOf: (id: string) => string;
}) {
  if (edges.length === 0) {
    return <p className="text-gray-400 text-sm">{emptyLabel}</p>;
  }
  return (
    <ul className="space-y-1">
      {edges.map((e) => (
        <li key={e.flowDependencyEdgeId}>
          <AppLink
            className="text-blue-600 hover:underline text-sm truncate block max-w-full"
            href={deepLinkFor(orgId, e.targetType as NodeTypeENUM, e.targetId)}
          >
            {nameOf(e.targetId)}
          </AppLink>
        </li>
      ))}
    </ul>
  );
}

export function SidePanel({ orgId, selected }: SidePanelProps) {
  const { t } = useTranslation('admin');

  // Pass fallback args so the hooks don't fire with undefined URL segments.
  // The hooks have `enabled: Boolean(orgId && targetType && targetId)`
  // so when selected is null both queries will be disabled.
  const { data: inboundData } = useInboundEdges(
    orgId,
    selected?.type,
    selected?.id,
  );
  const { data: outboundData } = useOutboundEdges(
    orgId,
    selected?.type,
    selected?.id,
  );

  const inbound = inboundData?.edges ?? [];
  const outbound = outboundData?.edges ?? [];

  // Resolve a display name for any node id referenced by this panel's edges.
  // nodeNames maps are keyed by node id; we check both inbound and outbound
  // maps since either may carry the selected node's own name.
  function nameOf(id: string): string {
    const fromInbound = inboundData?.nodeNames?.[id];
    const fromOutbound = outboundData?.nodeNames?.[id];
    const fromSelected = id === selected?.id && selected.name ? selected.name : undefined;
    return fromInbound ?? fromOutbound ?? fromSelected ?? truncateId(id);
  }

  if (!selected) {
    return (
      <aside
        aria-label={t('dependencyGraph.sidePanel.inbound')}
        className="w-72 border-l p-3 text-sm text-gray-500"
        data-testid="side-panel-empty"
      >
        {t('dependencyGraph.sidePanel.selectPrompt')}
      </aside>
    );
  }

  const emptyLabel = t('dependencyGraph.sidePanel.empty');

  const openLabelKey =
    selected.type === NodeTypeENUM.FLOW
      ? 'dependencyGraph.sidePanel.openFlow'
      : selected.type === NodeTypeENUM.CONNECTOR_INSTANCE
        ? 'dependencyGraph.sidePanel.openConnectors'
        : 'dependencyGraph.sidePanel.openSecrets';

  return (
    <aside
      aria-label={t('dependencyGraph.sidePanel.inbound')}
      className="w-72 border-l p-3 text-sm"
      data-testid="side-panel"
    >
      <div className="mb-3 flex flex-col gap-1">
        <h2 className="font-semibold truncate" title={selected.id}>
          {nameOf(selected.id)}
        </h2>
        <AppLink
          href={deepLinkFor(orgId, selected.type, selected.id)}
          className="text-xs text-blue-600 hover:underline dark:text-blue-400"
        >
          {t(openLabelKey)}
        </AppLink>
      </div>

      <section className="mb-4">
        <h3 className="mb-1 text-xs font-medium uppercase tracking-wide text-gray-500">
          {t('dependencyGraph.sidePanel.inbound')}
        </h3>
        <EdgeList edges={inbound} orgId={orgId} emptyLabel={emptyLabel} nameOf={nameOf} />
      </section>

      <section>
        <h3 className="mb-1 text-xs font-medium uppercase tracking-wide text-gray-500">
          {t('dependencyGraph.sidePanel.outbound')}
        </h3>
        <OutboundList edges={outbound} orgId={orgId} emptyLabel={emptyLabel} nameOf={nameOf} />
      </section>
    </aside>
  );
}
