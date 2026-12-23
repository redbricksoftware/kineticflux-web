import { useTranslation } from 'react-i18next';
import { Section, LoadingState, ErrorState, RefreshFailed } from '@/components/ui';
import { useAlertStore } from '@/stores/alertStore';
import { messageFor } from '@/lib/httpError';
import { useEligibleFlows } from '@/api/mcp-servers/useMcpServers';
import { useAssignFlow, useRemoveFlow } from '@/api/mcp-servers/useMcpServerMutations';
import type { McpServerDetailResponseDTO, UpsertMcpServerFlowDTO } from '@/api/mcp-servers';
import { FlowAssignmentRow } from './FlowAssignmentRow';

interface Props {
  orgId: string;
  server: McpServerDetailResponseDTO;
  canManage: boolean;
}

/**
 * Detail-page Flows tab (program D task 13, spec §15). Two sections:
 *   1. Current toolset preview — `server.tools`, exactly what MCP clients see
 *      (derived server-side via `McpServerToolsetService.resolveToolset`).
 *   2. Eligible-flow picker — every org flow annotated with MCP-exposure
 *      eligibility (`GET /:id/eligible-flows`), with per-row assign/remove/
 *      override actions delegated to `FlowAssignmentRow`.
 */
export function FlowsTab({ orgId, server, canManage }: Props) {
  const { t } = useTranslation('mcp-servers');
  const pushAlert = useAlertStore((s) => s.push);

  const query = useEligibleFlows(orgId, server.mcpServerId);
  const { data: eligibleFlows, isLoading, isError } = query;
  const assignMutation = useAssignFlow(orgId);
  const removeMutation = useRemoveFlow(orgId);

  const handleAssign = (flowId: string, body: UpsertMcpServerFlowDTO) => {
    assignMutation.mutate(
      { mcpServerId: server.mcpServerId, flowId, body },
      {
        onError: (err: unknown) => {
          pushAlert({ variant: 'error', title: messageFor(err, t) });
        },
      },
    );
  };

  const handleRemove = (flowId: string) => {
    removeMutation.mutate(
      { mcpServerId: server.mcpServerId, flowId },
      {
        onError: (err: unknown) => {
          pushAlert({ variant: 'error', title: messageFor(err, t) });
        },
      },
    );
  };

  return (
    <div className="space-y-8">
      <Section title={t('detail.tools.title')}>
        {server.tools.length === 0 ? (
          <p className="text-sm text-zinc-500 dark:text-zinc-400">{t('detail.tools.empty')}</p>
        ) : (
          <ul className="space-y-2">
            {server.tools.map((tool) => (
              <li
                key={tool.toolName}
                className="rounded-lg border border-zinc-200 p-3 dark:border-zinc-700"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <code className="rounded bg-zinc-100 px-1.5 py-0.5 text-purple-700 dark:bg-zinc-800 dark:text-purple-400">
                    {tool.toolName}
                  </code>
                  <span className="text-xs text-zinc-500 dark:text-zinc-400">
                    {t('detail.tools.fromFlow', { flowName: tool.flowName })}
                  </span>
                </div>
                <p className="mt-1 text-sm text-zinc-700 dark:text-zinc-300">{tool.description}</p>
                {tool.inputFields.length > 0 && (
                  <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                    {t('detail.tools.inputFields', { fields: tool.inputFields.join(', ') })}
                  </p>
                )}
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title={t('detail.flows.title')}>
        <RefreshFailed query={query} />
        {isLoading ? (
          <LoadingState label={t('common:status.loading')} />
        ) : isError && !eligibleFlows ? (
          <ErrorState title={t('detail.flows.couldNotLoad')} />
        ) : (eligibleFlows ?? []).length === 0 ? (
          <p className="text-sm text-zinc-500 dark:text-zinc-400">{t('detail.flows.empty')}</p>
        ) : (
          <ul className="space-y-2">
            {(eligibleFlows ?? []).map((flow) => (
              <FlowAssignmentRow
                key={flow.flowId}
                flow={flow}
                mode={server.mode}
                canManage={canManage}
                isSaving={assignMutation.isPending || removeMutation.isPending}
                onAssign={(body) => handleAssign(flow.flowId, body)}
                onRemove={() => handleRemove(flow.flowId)}
              />
            ))}
          </ul>
        )}
      </Section>
    </div>
  );
}
