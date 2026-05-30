import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Server } from 'lucide-react';
import { PermissionENUM } from '@kineticflux/shared-dto/enums/index';
import { useAuthStore } from '@/auth/authStore';
import { useActiveOrgId } from '@/auth/useActiveOrgId';
import { useAlertStore } from '@/stores/alertStore';
import { Button } from '@/components/ui/button';
import { useAgents } from '@/api/agents/useAgents';
import {
  useRegenerateRegistrationToken,
  useRotateSessionToken,
  useRevokeAgent,
  useDeleteAgent,
} from '@/api/agents/useAgentMutations';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import type { AgentRegistrationResponseDto } from '@/api/agents';
import { sortAgents } from './agentUtils';
import { AgentCard } from './AgentCard';
import { CreateAgentModal } from './CreateAgentModal';
import { OttRevealModal } from './OttRevealModal';
import { ConfirmActionModal } from './ConfirmActionModal';

type ConfirmAction = {
  type: 'revoke' | 'delete' | 'rotate';
  agentId: string;
};

/** Axios-style error shape we read off failed mutations (status + message). */
type ApiError = { response?: { status?: number }; message?: string };

export function AgentsPage() {
  const { t } = useTranslation('settings');
  const orgId = useActiveOrgId() ?? '';
  const has = useAuthStore((s) => s.hasPermission);
  const pushAlert = useAlertStore((s) => s.push);

  const { data: agents, isLoading } = useAgents(orgId);
  const regenerateMutation = useRegenerateRegistrationToken(orgId);
  const rotateMutation = useRotateSessionToken(orgId);
  const revokeMutation = useRevokeAgent(orgId);
  const deleteMutation = useDeleteAgent(orgId);

  const [showCreate, setShowCreate] = useState(false);
  const [ottData, setOttData] = useState<AgentRegistrationResponseDto | null>(null);
  const [confirmAction, setConfirmAction] = useState<ConfirmAction | null>(null);
  const [rotateResult, setRotateResult] = useState<string | null>(null);

  const canCreate = has(orgId, PermissionENUM.AGENT_CREATE);
  const sorted = agents ? sortAgents(agents) : [];

  const handleRegenerate = (agentId: string) => {
    regenerateMutation.mutate(agentId, {
      onSuccess: (data) => setOttData(data),
      onError: (err: unknown) => {
        const e = err as ApiError;
        const status = e.response?.status;
        if (status === 400 || status === 409) {
          pushAlert({ variant: 'error', title: t('agents.error.regenerateWrongStatus') });
        } else {
          pushAlert({ variant: 'error', title: e.message ?? 'Failed to regenerate token' });
        }
      },
    });
  };

  const handleConfirm = () => {
    if (!confirmAction) return;
    const { type, agentId } = confirmAction;

    if (type === 'revoke') {
      revokeMutation.mutate(agentId, {
        onSuccess: () => setConfirmAction(null),
        onError: (err: unknown) =>
          pushAlert({
            variant: 'error',
            title: (err as ApiError).message ?? 'Failed to revoke agent',
          }),
      });
    } else if (type === 'delete') {
      deleteMutation.mutate(agentId, {
        onSuccess: () => setConfirmAction(null),
        onError: (err: unknown) => {
          const e = err as ApiError;
          if (e.response?.status === 409) {
            pushAlert({ variant: 'error', title: t('agents.error.inUse') });
          } else {
            pushAlert({ variant: 'error', title: e.message ?? 'Failed to delete agent' });
          }
          setConfirmAction(null);
        },
      });
    } else if (type === 'rotate') {
      rotateMutation.mutate(agentId, {
        onSuccess: (data) => {
          setConfirmAction(null);
          setRotateResult(data.sessionToken);
        },
        onError: (err: unknown) =>
          pushAlert({
            variant: 'error',
            title: (err as ApiError).message ?? 'Failed to rotate token',
          }),
      });
    }
  };

  const confirmMeta = confirmAction
    ? {
        revoke: {
          title: t('agents.confirm.revoke.title'),
          body: t('agents.confirm.revoke.body'),
          label: t('agents.actions.revoke'),
        },
        delete: {
          title: t('agents.confirm.delete.title'),
          body: t('agents.confirm.delete.body'),
          label: t('agents.actions.delete'),
        },
        rotate: {
          title: t('agents.confirm.rotate.title'),
          body: t('agents.confirm.rotate.body'),
          label: t('agents.actions.rotate'),
        },
      }[confirmAction.type]
    : null;

  const isPending =
    revokeMutation.isPending || deleteMutation.isPending || rotateMutation.isPending;

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-20 text-muted-fg">
        Loading...
      </div>
    );
  }

  return (
    <div>
      {/* Header */}
      <div className="mb-6 flex items-center justify-between">
        <div>
          <h2 className="text-lg font-semibold">{t('agents.title')}</h2>
          <p className="text-sm text-muted-fg">{t('agents.subtitle')}</p>
        </div>
        {canCreate && sorted.length > 0 && (
          <Button onClick={() => setShowCreate(true)}>{t('agents.create')}</Button>
        )}
      </div>

      {/* Empty state */}
      {sorted.length === 0 && (
        <div className="flex flex-col items-center justify-center py-20 text-center">
          <Server size={48} className="mb-3 text-muted-fg" strokeWidth={1} />
          <h3 className="mb-1 text-base font-semibold">{t('agents.emptyTitle')}</h3>
          <p className="mb-5 max-w-sm text-sm text-muted-fg">
            {t('agents.emptyDescription')}
          </p>
          {canCreate && (
            <Button onClick={() => setShowCreate(true)}>
              {t('agents.createFirst')}
            </Button>
          )}
        </div>
      )}

      {/* Agent list */}
      <div className="space-y-3">
        {sorted.map((agent) => (
          <AgentCard
            key={agent.agentId}
            agent={agent}
            orgId={orgId}
            onRegenerate={handleRegenerate}
            onRotate={(id) => setConfirmAction({ type: 'rotate', agentId: id })}
            onRevoke={(id) => setConfirmAction({ type: 'revoke', agentId: id })}
            onDelete={(id) => setConfirmAction({ type: 'delete', agentId: id })}
          />
        ))}
      </div>

      {/* Create modal */}
      <CreateAgentModal
        open={showCreate}
        onClose={() => setShowCreate(false)}
        orgId={orgId}
        onCreated={(data) => setOttData(data)}
      />

      {/* OTT reveal modal */}
      <OttRevealModal
        open={ottData !== null}
        onClose={() => setOttData(null)}
        data={ottData}
      />

      {/* Confirm action modal */}
      {confirmAction && confirmMeta && (
        <ConfirmActionModal
          open
          onClose={() => setConfirmAction(null)}
          onConfirm={handleConfirm}
          title={confirmMeta.title}
          body={confirmMeta.body}
          confirmLabel={confirmMeta.label}
          isPending={isPending}
        />
      )}

      {/* Session token reveal (after rotate) */}
      {rotateResult !== null && (
        <SessionTokenRevealModal
          token={rotateResult}
          onClose={() => setRotateResult(null)}
        />
      )}
    </div>
  );
}

function SessionTokenRevealModal({
  token,
  onClose,
}: {
  token: string;
  onClose: () => void;
}) {
  const { t } = useTranslation('settings');
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    await navigator.clipboard.writeText(token);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <Dialog open onOpenChange={() => {}}>
      <DialogContent
        className="sm:max-w-md"
        onPointerDownOutside={(e) => e.preventDefault()}
        onEscapeKeyDown={(e) => e.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle>{t('agents.rotate.title')}</DialogTitle>
        </DialogHeader>

        <div className="rounded-lg border border-amber-700 bg-amber-950/50 p-3">
          <p className="text-sm text-amber-300">
            {t('agents.warningIcon')} {t('agents.rotate.warning')}
          </p>
        </div>

        <div>
          <p className="mb-1.5 text-xs uppercase tracking-wider text-muted-fg">
            {t('agents.rotate.label')}
          </p>
          <div className="relative rounded-md border border-border bg-black p-3 font-mono text-xs text-fg">
            <pre className="whitespace-pre-wrap break-all">{token}</pre>
            <button
              type="button"
              onClick={handleCopy}
              className="absolute right-2 top-2 rounded border border-border px-2 py-0.5 text-xs text-blue-400 hover:bg-muted"
            >
              {copied ? t('agents.ott.copied') : '📋 Copy'}
            </button>
          </div>
        </div>

        <DialogFooter>
          <Button onClick={onClose}>{t('agents.rotate.done')}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
