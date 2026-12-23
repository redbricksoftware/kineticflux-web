import { useTranslation } from 'react-i18next';
import { SecondaryButton, DeleteButton } from '@/components/ui';
import { useAuthStore } from '@/auth/authStore';
import { PermissionENUM } from '@kineticflux/shared-dto/enums/index';
import { formatRelativeTime } from '@/lib/format/relativeTime';
import type { AgentResponseDto } from '@/api/agents';
import {
  getConnectionStatus,
  type ConnectionStatus,
} from './agentUtils';

interface Props {
  agent: AgentResponseDto;
  orgId: string;
  onRegenerate: (agentId: string) => void;
  onRotate: (agentId: string) => void;
  onRevoke: (agentId: string) => void;
  onDelete: (agentId: string) => void;
  onEnrol: (agentId: string) => void;
  isEnrolling: boolean;
  onRemoveKey: (agentId: string) => void;
  onShowDelivered: (agent: AgentResponseDto) => void;
}

const STATUS_DOT: Record<ConnectionStatus, string> = {
  connected: 'bg-green-400 shadow-[0_0_6px_theme(colors.green.400)]',
  disconnected: 'bg-zinc-500',
  pending: 'bg-amber-400',
  revoked: 'bg-zinc-600',
};

type StatusBadge = { bg: string; text: string; key: string };

const REVOKED_BADGE: StatusBadge = { bg: 'bg-zinc-800', text: 'text-zinc-400', key: 'agents.status.revoked' };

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
  onEnrol,
  isEnrolling,
  onRemoveKey,
  onShowDelivered,
}: Props) {
  const { t } = useTranslation(['settings', 'common']);
  const has = useAuthStore((s) => s.hasPermission);
  const connectionStatus = getConnectionStatus(agent);
  const badge = STATUS_BADGE[agent.status] ?? REVOKED_BADGE;
  const isRevoked = agent.status === 'REVOKED';
  const isPending = agent.status === 'PENDING_REGISTRATION';

  const canUpdate = has(orgId, PermissionENUM.AGENT_UPDATE);
  const canDelete = has(orgId, PermissionENUM.AGENT_DELETE);
  const isActive = agent.status === 'ACTIVE';
  // An older svc sends no secrets to agents, and says nothing of a key.
  const knowsKeys = agent.keyFingerprint !== undefined;
  // Who enrols a key gets the saved secrets of the runs.
  const canChangeKey = knowsKeys && isActive && canUpdate && has(orgId, PermissionENUM.SECRET_MANAGE);

  const connectionLine = (): string => {
    if (isPending) return t('agents.waitingRegistration');
    if (connectionStatus === 'connected' && agent.lastConnectedAt)
      return `${t('agents.connected')} · ${t('agents.connectionOpened', { time: formatRelativeTime(agent.lastConnectedAt, t) })}`;
    // An older disconnect says nothing about a connection that ended without one.
    if (agent.lastDisconnectedAt && !(agent.lastConnectedAt && new Date(agent.lastConnectedAt) > new Date(agent.lastDisconnectedAt)))
      return t('agents.offlineSince', { time: formatRelativeTime(agent.lastDisconnectedAt, t) });
    return t('agents.disconnected');
  };

  const borderClass = isPending
    ? 'border-amber-700 bg-gradient-to-r from-amber-950/30 to-transparent'
    : 'border-zinc-200 dark:border-zinc-700';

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
            <p className="mb-2 text-xs text-zinc-500 dark:text-zinc-400">{agent.description}</p>
          )}

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-zinc-500 dark:text-zinc-400">
            <span>{connectionLine()}</span>
            {agent.lastConnectedFromIp && !isPending && (
              <span>
                {t('agents.card.ipLabel')}{' '}
                <code className="rounded bg-zinc-100 dark:bg-zinc-800 px-1.5 py-0.5 text-purple-700 dark:text-purple-400">
                  {agent.lastConnectedFromIp}
                </code>
              </span>
            )}
            {!isRevoked && (
              <span>{t('agents.concurrency', { count: agent.runsMaxConcurrent })}</span>
            )}
          </div>

          {isActive && knowsKeys && (
            <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
              {agent.keyFingerprint ? (
                <>
                  {t('agents.key.label')}{' '}
                  <code className="break-all rounded bg-zinc-100 dark:bg-zinc-800 px-1.5 py-0.5">{agent.keyFingerprint}</code>
                  {agent.keyEnrolledAt && <> {t('agents.key.since', { time: formatRelativeTime(agent.keyEnrolledAt, t) })}</>}
                </>
              ) : (
                t('agents.key.none')
              )}
            </p>
          )}

          {agent.egressIpAllowlist && agent.egressIpAllowlist.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {agent.egressIpAllowlist.map((cidr) => (
                <span
                  key={cidr}
                  className="rounded bg-zinc-100 dark:bg-zinc-800 px-2 py-0.5 font-mono text-xs text-indigo-700 dark:text-indigo-400"
                >
                  {cidr}
                </span>
              ))}
            </div>
          )}
        </div>

        <div className="ml-4 flex flex-wrap justify-end gap-2">
          {isPending && canUpdate && (
            <SecondaryButton
              onClick={() => onRegenerate(agent.agentId)}
            >
              {t('agents.actions.regenerate')}
            </SecondaryButton>
          )}
          {agent.status === 'ACTIVE' && canUpdate && (
            <>
              <SecondaryButton
                onClick={() => onRotate(agent.agentId)}
              >
                {t('agents.actions.rotate')}
              </SecondaryButton>
              <SecondaryButton
                className="border-amber-700 text-amber-700 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950"
                onClick={() => onRevoke(agent.agentId)}
              >
                {t('agents.actions.revoke')}
              </SecondaryButton>
            </>
          )}
          {canChangeKey && (
            <SecondaryButton disabled={isEnrolling} onClick={() => onEnrol(agent.agentId)}>{t(agent.keyFingerprint ? 'agents.actions.replaceKey' : 'agents.actions.enrolKey')}</SecondaryButton>
          )}
          {canChangeKey && agent.keyFingerprint && (
            <SecondaryButton onClick={() => onRemoveKey(agent.agentId)}>{t('agents.actions.removeKey')}</SecondaryButton>
          )}
          {knowsKeys && canUpdate && !isPending && (
            <SecondaryButton onClick={() => onShowDelivered(agent)}>{t('agents.actions.delivered')}</SecondaryButton>
          )}
          {canDelete && (
            <DeleteButton
              onClick={() => onDelete(agent.agentId)}
            >
              {t('agents.actions.delete')}
            </DeleteButton>
          )}
        </div>
      </div>
    </div>
  );
}
