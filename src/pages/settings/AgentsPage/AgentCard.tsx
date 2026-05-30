import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { useAuthStore } from '@/auth/authStore';
import { PermissionENUM } from '@kineticflux/shared-dto/enums/index';
import type { AgentResponseDto } from '@/api/agents';
import {
  getConnectionStatus,
  formatRelativeTime,
  type ConnectionStatus,
} from './agentUtils';

interface Props {
  agent: AgentResponseDto;
  orgId: string;
  onRegenerate: (agentId: string) => void;
  onRotate: (agentId: string) => void;
  onRevoke: (agentId: string) => void;
  onDelete: (agentId: string) => void;
}

const STATUS_DOT: Record<ConnectionStatus, string> = {
  connected: 'bg-green-400 shadow-[0_0_6px_theme(colors.green.400)]',
  disconnected: 'bg-gray-500',
  pending: 'bg-amber-400',
  revoked: 'bg-gray-600',
};

type StatusBadge = { bg: string; text: string; key: string };

const REVOKED_BADGE: StatusBadge = { bg: 'bg-gray-800', text: 'text-gray-400', key: 'agents.status.revoked' };

const STATUS_BADGE: Record<string, StatusBadge> = {
  ACTIVE: { bg: 'bg-green-950', text: 'text-green-400', key: 'agents.status.active' },
  PENDING_REGISTRATION: { bg: 'bg-amber-950', text: 'text-amber-400', key: 'agents.status.pending' },
  REVOKED: REVOKED_BADGE,
};

export function AgentCard({
  agent,
  orgId,
  onRegenerate,
  onRotate,
  onRevoke,
  onDelete,
}: Props) {
  const { t } = useTranslation('settings');
  const has = useAuthStore((s) => s.hasPermission);
  const connectionStatus = getConnectionStatus(agent);
  const badge = STATUS_BADGE[agent.status] ?? REVOKED_BADGE;
  const isRevoked = agent.status === 'REVOKED';
  const isPending = agent.status === 'PENDING_REGISTRATION';

  const canUpdate = has(orgId, PermissionENUM.AGENT_UPDATE);
  const canDelete = has(orgId, PermissionENUM.AGENT_DELETE);

  const connectionLine = (): string => {
    if (isPending) return t('agents.waitingRegistration');
    if (connectionStatus === 'connected')
      return `${t('agents.connected')} · ${t('agents.lastSeen', { time: formatRelativeTime(agent.lastConnectedAt) })}`;
    if (agent.lastDisconnectedAt)
      return t('agents.offlineSince', { time: formatRelativeTime(agent.lastDisconnectedAt) });
    return t('agents.disconnected');
  };

  const borderClass = isPending
    ? 'border-amber-700 bg-gradient-to-r from-amber-950/30 to-transparent'
    : 'border-border';

  return (
    <div
      className={`rounded-lg border p-4 ${borderClass} ${isRevoked ? 'opacity-50' : ''}`}
    >
      <div className="flex items-start justify-between">
        <div className="min-w-0 flex-1">
          <div className="mb-1 flex items-center gap-2">
            <div
              className={`h-2.5 w-2.5 shrink-0 rounded-full ${STATUS_DOT[connectionStatus]}`}
            />
            <span className="truncate text-sm font-semibold">{agent.name}</span>
            <span
              className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs ${badge.bg} ${badge.text}`}
            >
              {t(badge.key)}
            </span>
          </div>

          {agent.description && (
            <p className="mb-2 text-xs text-muted-fg">{agent.description}</p>
          )}

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-fg">
            <span>{connectionLine()}</span>
            {agent.lastConnectedFromIp && !isPending && (
              <span>
                {t('agents.card.ipLabel')}{' '}
                <code className="rounded bg-muted px-1.5 py-0.5 text-purple-400">
                  {agent.lastConnectedFromIp}
                </code>
              </span>
            )}
            {!isRevoked && (
              <span>{t('agents.concurrency', { count: agent.runsMaxConcurrent })}</span>
            )}
          </div>

          {agent.egressIpAllowlist && agent.egressIpAllowlist.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {agent.egressIpAllowlist.map((cidr) => (
                <span
                  key={cidr}
                  className="rounded bg-muted px-2 py-0.5 font-mono text-xs text-indigo-400"
                >
                  {cidr}
                </span>
              ))}
            </div>
          )}
        </div>

        <div className="ml-4 flex shrink-0 gap-2">
          {isPending && canUpdate && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => onRegenerate(agent.agentId)}
            >
              {t('agents.actions.regenerate')}
            </Button>
          )}
          {agent.status === 'ACTIVE' && canUpdate && (
            <>
              <Button
                variant="outline"
                size="sm"
                onClick={() => onRotate(agent.agentId)}
              >
                {t('agents.actions.rotate')}
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="border-amber-700 text-amber-400 hover:bg-amber-950"
                onClick={() => onRevoke(agent.agentId)}
              >
                {t('agents.actions.revoke')}
              </Button>
            </>
          )}
          {canDelete && (
            <Button
              variant="outline"
              size="sm"
              className="border-red-700 text-red-400 hover:bg-red-950"
              onClick={() => onDelete(agent.agentId)}
            >
              {t('agents.actions.delete')}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
