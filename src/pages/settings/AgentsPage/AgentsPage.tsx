import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { PermissionENUM } from '@kineticflux/shared-dto/enums/index';
import { useAuthStore } from '@/auth/authStore';
import { useActiveOrgId } from '@/auth/useActiveOrgId';
import { useAlertStore } from '@/stores/alertStore';
import { messageFor, httpStatusOf } from '@/lib/httpError';
import {
  PrimaryButton,
  FormDialog,
  PageHeader,
  EmptyState,
  ErrorState,
  SecondaryButton,
  LoadingState,
  Banner,
} from '@/components/ui';
import { useAgents } from '@/api/agents/useAgents';
import {
  useRegenerateRegistrationToken,
  useRotateSessionToken,
  useRevokeAgent,
  useDeleteAgent,
} from '@/api/agents/useAgentMutations';
import { useCreateEnrolmentCode, useDeliveredSecrets, useRemoveAgentKey, type AgentEnrolmentCode } from '@/api/agents/agentSecrets';
import type { AgentRegistrationResponseDto } from '@/api/agents';
import { sortAgents } from './agentUtils';
import { AgentCard } from './AgentCard';
import { CreateAgentModal } from './CreateAgentModal';
import { LeaveGuard } from '@/components/LeaveGuard';
import { OttRevealModal } from './OttRevealModal';
import { ConfirmActionModal } from './ConfirmActionModal';
import { DeliveredSecretsDialog, type DeliveredTo } from './DeliveredSecretsDialog';
import { useOneAtATime } from '@/lib/useOneAtATime';
import { EnrolmentCodeDialog } from './EnrolmentCodeDialog';
import { SecretDelivery } from './SecretDelivery';

type ConfirmAction = {
  type: 'revoke' | 'delete' | 'rotate' | 'removeKey';
  agentId: string;
};

export function AgentsPage() {
  const { t } = useTranslation('settings');
  const orgId = useActiveOrgId() ?? '';
  const has = useAuthStore((s) => s.hasPermission);
  const pushAlert = useAlertStore((s) => s.push);

  const { data: agents, isLoading, isError, refetch } = useAgents(orgId);
  const regenerateMutation = useRegenerateRegistrationToken(orgId);
  const rotateMutation = useRotateSessionToken(orgId);
  const revokeMutation = useRevokeAgent(orgId);
  const deleteMutation = useDeleteAgent(orgId);

  const [showCreate, setShowCreate] = useState(false);
  const [ottData, setOttData] = useState<AgentRegistrationResponseDto | null>(null);
  const [confirmAction, setConfirmAction] = useState<ConfirmAction | null>(null);
  const [rotateResult, setRotateResult] = useState<string | null>(null);
  const [enrolment, setEnrolment] = useState<AgentEnrolmentCode | null>(null);
  const [deliveredTo, setDeliveredTo] = useState<DeliveredTo | null>(null);
  const oneAtATime = useOneAtATime();
  const enrolMutation = useCreateEnrolmentCode(orgId);
  const removeKeyMutation = useRemoveAgentKey(orgId);

  // Loaded with the question, before the agent is gone (D16). An older svc sends no secrets to agents.
  const ending = confirmAction?.type === 'revoke' || confirmAction?.type === 'delete' ? agents?.find(({ agentId }) => agentId === confirmAction.agentId) : undefined;
  const asksDelivered = ending?.keyFingerprint !== undefined && has(orgId, PermissionENUM.AGENT_UPDATE);
  const delivered = useDeliveredSecrets(orgId, asksDelivered ? ending.agentId : undefined);
  /** What the agent has received, it keeps: shown with the advice, unless it is known that there is nothing. */
  const showDelivered = (after: 'revoke' | 'delete') => {
    if (asksDelivered && delivered.data?.length !== 0) setDeliveredTo({ agentId: ending.agentId, name: ending.name, after });
  };

  const canCreate = has(orgId, PermissionENUM.AGENT_CREATE);
  const sorted = agents ? sortAgents(agents) : [];

  const handleRegenerate = (agentId: string) => {
    regenerateMutation.mutate(agentId, {
      onSuccess: (data) => setOttData(data),
      onError: (err: unknown) => {
        const status = httpStatusOf(err);
        if (status === 400 || status === 409) {
          pushAlert({ variant: 'error', title: t('agents.error.regenerateWrongStatus') });
        } else {
          pushAlert({ variant: 'error', title: messageFor(err, t) });
        }
      },
    });
  };

  const handleEnrol = (agentId: string) => oneAtATime((done) => {
    enrolMutation.mutate(agentId, {
      onSuccess: setEnrolment,
      onSettled: done,
      onError: (err: unknown) => pushAlert({ variant: 'error', title: httpStatusOf(err) === 409 ? t('agents.error.enrolNotActive') : messageFor(err, t) }),
    });
  });

  const handleConfirm = () => {
    if (!confirmAction) return;
    const { type, agentId } = confirmAction;

    if (type === 'revoke') {
      revokeMutation.mutate(agentId, {
        onSuccess: () => {
          setConfirmAction(null);
          showDelivered('revoke');
        },
        onError: (err: unknown) =>
          pushAlert({
            variant: 'error',
            title: messageFor(err, t),
          }),
      });
    } else if (type === 'delete') {
      deleteMutation.mutate(agentId, {
        onSuccess: () => {
          setConfirmAction(null);
          showDelivered('delete');
        },
        onError: (err: unknown) => {
          const status = httpStatusOf(err);
          if (status === 409) {
            pushAlert({ variant: 'error', title: t('agents.error.inUse') });
          } else {
            pushAlert({ variant: 'error', title: messageFor(err, t) });
          }
          setConfirmAction(null);
        },
      });
    } else if (type === 'removeKey') {
      removeKeyMutation.mutate(agentId, {
        onSuccess: () => setConfirmAction(null),
        onError: (err: unknown) => pushAlert({ variant: 'error', title: messageFor(err, t) }),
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
            title: messageFor(err, t),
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
        removeKey: {
          title: t('agents.confirm.removeKey.title'),
          body: t('agents.confirm.removeKey.body'),
          label: t('agents.actions.removeKey'),
        },
        rotate: {
          title: t('agents.confirm.rotate.title'),
          body: t('agents.confirm.rotate.body'),
          label: t('agents.actions.rotate'),
        },
      }[confirmAction.type]
    : null;

  const isPending =
    revokeMutation.isPending || deleteMutation.isPending || rotateMutation.isPending || removeKeyMutation.isPending;

  // Shown once, and nobody can get them again: they do not depend on the list (web-924-05).
  const tokens = (
    <>
      {/* OTT reveal modal */}
      <OttRevealModal
        open={ottData !== null}
        onClose={() => setOttData(null)}
        data={ottData}
      />

      {enrolment && (
        <EnrolmentCodeDialog
          data={enrolment}
          onClose={() => {
            setEnrolment(null);
            enrolMutation.reset();
            void refetch();
          }}
        />
      )}

      {deliveredTo && <DeliveredSecretsDialog orgId={orgId} to={deliveredTo} onClose={() => setDeliveredTo(null)} />}

      {/* Session token reveal (after rotate) */}
      {rotateResult !== null && (
        <SessionTokenRevealModal
          token={rotateResult}
          onClose={() => setRotateResult(null)}
        />
      )}
    </>
  );

  if (isLoading) {
    return <>{tokens}<LoadingState label={t('state.loading')} /></>;
  }

  if (isError && !agents) {
    return (
      <>
        {tokens}
        <ErrorState
          title={t('state.networkError')}
          action={<SecondaryButton type="button" onClick={() => void refetch()}>{t('state.retry')}</SecondaryButton>}
        />
      </>
    );
  }

  return (
    <div>
      {tokens}
      <PageHeader
        title={t('agents.title')}
        description={t('agents.subtitle')}
        actions={
          canCreate && sorted.length > 0 ? (
            <PrimaryButton onClick={() => setShowCreate(true)}>{t('agents.create')}</PrimaryButton>
          ) : undefined
        }
      />

      <SecretDelivery orgId={orgId} />

      {/* Empty state */}
      {sorted.length === 0 && (
        <EmptyState
          title={t('agents.emptyTitle')}
          description={t('agents.emptyDescription')}
          action={
            canCreate ? (
              <PrimaryButton onClick={() => setShowCreate(true)}>
                {t('agents.createFirst')}
              </PrimaryButton>
            ) : undefined
          }
        />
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
            onEnrol={handleEnrol}
            isEnrolling={enrolMutation.isPending}
            onRemoveKey={(id) => setConfirmAction({ type: 'removeKey', agentId: id })}
            onShowDelivered={({ agentId, name }) => setDeliveredTo({ agentId, name })}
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

      {/* Confirm action modal */}
      {confirmAction && confirmMeta && (
        <ConfirmActionModal
          open
          onClose={() => setConfirmAction(null)}
          onConfirm={handleConfirm}
          title={confirmMeta.title}
          body={asksDelivered && delivered.data?.length ? `${confirmMeta.body} ${t('agents.confirm.hasReceived', { count: delivered.data.length })}` : confirmMeta.body}
          confirmLabel={confirmMeta.label}
          isPending={isPending}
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
  const pushAlert = useAlertStore((s) => s.push);
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(token);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      pushAlert({ variant: 'error', title: t('agents.rotate.copyFailed') });
    }
  };

  return (
    <FormDialog
      open
      onClose={() => {}}
      title={t('agents.rotate.title')}
      footer={
        <PrimaryButton onClick={onClose}>{t('agents.rotate.done')}</PrimaryButton>
      }
    >
      <LeaveGuard question={t('agents.rotate.leave')} />
      <div className="space-y-4">
        <Banner intent="warning">
          {t('agents.warningIcon')} {t('agents.rotate.warning')}
        </Banner>

        <div>
          <p className="mb-1.5 text-xs uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
            {t('agents.rotate.label')}
          </p>
          <div className="relative rounded-md border border-zinc-200 dark:border-zinc-700 bg-zinc-950 p-3 font-mono text-xs text-white">
            <pre className="whitespace-pre-wrap break-all">{token}</pre>
            {/* eslint-disable-next-line no-restricted-syntax -- custom bordered copy chip overlaid in the code-block corner; an intent button's `relative` + base padding/colors break the absolute overlay */}
            <button
              type="button"
              onClick={() => void handleCopy()}
              aria-label={t('agents.rotate.copyAriaLabel')}
              className="absolute right-2 top-2 rounded border border-zinc-700 px-2 py-0.5 text-xs text-blue-400 hover:bg-zinc-800"
            >
              {copied ? t('agents.ott.copied') : t('agents.ott.copy')}
            </button>
          </div>
        </div>
      </div>
    </FormDialog>
  );
}
