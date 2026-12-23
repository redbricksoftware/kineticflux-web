import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Section,
  LoadingState,
  ErrorState,
  StatusBadge,
  PrimaryButton,
  SecondaryButton,
  DangerConfirmDialog,
  Input,
  Field,
  Label,
  RefreshFailed,
  UnsavedWork,
} from '@/components/ui';
import { useAlertStore } from '@/stores/alertStore';
import { messageFor } from '@/lib/httpError';
import { formatRelativeTime } from '@/lib/format/relativeTime';
import { useMcpClients } from '@/api/mcp-servers/useMcpServers';
import { useMintMcpClient, useRevokeMcpClient } from '@/api/mcp-servers/useMcpServerMutations';
import type {
  McpServerDetailResponseDTO,
  McpClientResponseDTO,
  McpClientSecretRevealDTO,
} from '@/api/mcp-servers';
import { OttRevealModal } from './OttRevealModal';

interface Props {
  orgId: string;
  server: McpServerDetailResponseDTO;
  canManage: boolean;
}

// Mirrors CreateMcpClientDTO's class-validator bounds (@MinLength(1) @MaxLength(120)).
const CLIENT_NAME_MAX = 120;

/**
 * Detail-page Clients tab (program D task 14, spec §8/§10) — M2M OAuth
 * client mint/list/revoke for this MCP server.
 *
 * Mint (`POST /:id/clients`) returns `McpClientSecretRevealDTO`, whose
 * plaintext `clientSecret` is shown EXACTLY ONCE via `OttRevealModal` and
 * never re-fetchable — the state holding it (`revealData`) is local to this
 * component and discarded the moment the modal's Done button fires.
 *
 * List (`GET /:id/clients`) returns `McpClientResponseDTO[]` — metadata
 * only (`clientId`, `clientName`, `disabledAt`, `lastUsedAt`, `createdAt`).
 * That DTO has no secret field, so there is nothing for this component to
 * accidentally render even if it tried.
 */
export function ClientsTab({ orgId, server, canManage }: Props) {
  const { t } = useTranslation('mcp-servers');
  const pushAlert = useAlertStore((s) => s.push);

  const query = useMcpClients(orgId, server.mcpServerId);
  const { data: clients, isLoading, isError } = query;
  const mintMutation = useMintMcpClient(orgId);
  const revokeMutation = useRevokeMcpClient(orgId);

  const [clientName, setClientName] = useState('');
  const [revealData, setRevealData] = useState<McpClientSecretRevealDTO | null>(null);
  const [revokeTarget, setRevokeTarget] = useState<McpClientResponseDTO | null>(null);

  const nameValid = clientName.trim().length >= 1 && clientName.trim().length <= CLIENT_NAME_MAX;

  const handleMint = () => {
    if (!nameValid) return;
    mintMutation.mutate(
      { mcpServerId: server.mcpServerId, body: { clientName: clientName.trim() } },
      {
        onSuccess: (data) => {
          setClientName('');
          setRevealData(data);
        },
        onError: (err: unknown) => {
          pushAlert({ variant: 'error', title: messageFor(err, t) });
        },
      },
    );
  };

  const handleRevokeConfirm = () => {
    if (!revokeTarget) return;
    revokeMutation.mutate(
      { mcpServerId: server.mcpServerId, clientId: revokeTarget.clientId },
      {
        onSuccess: () => setRevokeTarget(null),
        onError: (err: unknown) => {
          pushAlert({ variant: 'error', title: messageFor(err, t) });
          setRevokeTarget(null);
        },
      },
    );
  };

  const sorted = [...(clients ?? [])].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
  );

  return (
    <div className="space-y-8">
      <UnsavedWork active={clientName !== ''} />
      {canManage && (
        <Section title={t('detail.clients.mint.title')}>
          <div className="flex flex-wrap items-end gap-3">
            <Field className="min-w-64 flex-1">
              <Label htmlFor="mcp-client-name">{t('detail.clients.mint.nameLabel')}</Label>
              <Input
                id="mcp-client-name"
                value={clientName}
                onChange={(e) => setClientName(e.target.value)}
                placeholder={t('detail.clients.mint.namePlaceholder')}
                maxLength={CLIENT_NAME_MAX}
              />
            </Field>
            <PrimaryButton onClick={handleMint} disabled={!nameValid || mintMutation.isPending}>
              {mintMutation.isPending ? t('detail.clients.mint.submitting') : t('detail.clients.mint.submit')}
            </PrimaryButton>
          </div>
        </Section>
      )}

      <Section title={t('detail.clients.title')}>
        <RefreshFailed query={query} />
        {isLoading ? (
          <LoadingState label={t('common:status.loading')} />
        ) : isError && !clients ? (
          <ErrorState title={t('detail.clients.couldNotLoad')} />
        ) : sorted.length === 0 ? (
          <p className="text-sm text-zinc-500 dark:text-zinc-400">{t('detail.clients.empty')}</p>
        ) : (
          <ul className="space-y-2">
            {sorted.map((client) => {
              const isRevoked = client.disabledAt !== null;
              return (
                <li
                  key={client.clientId}
                  className={`rounded-lg border p-3 border-zinc-200 dark:border-zinc-700 ${isRevoked ? 'opacity-50' : ''}`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="mb-1 flex items-center gap-2">
                        <span className="truncate text-sm font-semibold">{client.clientName}</span>
                        {isRevoked && (
                          <StatusBadge intent="neutral">{t('detail.clients.status.revoked')}</StatusBadge>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-zinc-500 dark:text-zinc-400">
                        <span>
                          {t('detail.clients.card.created', {
                            time: formatRelativeTime(String(client.createdAt), t),
                          })}
                        </span>
                        <span>
                          {client.lastUsedAt
                            ? t('detail.clients.card.lastUsed', {
                                time: formatRelativeTime(String(client.lastUsedAt), t),
                              })
                            : t('detail.clients.card.neverUsed')}
                        </span>
                      </div>
                    </div>
                    {!isRevoked && canManage && (
                      <SecondaryButton
                        className="shrink-0 border-amber-700 text-amber-700 hover:bg-amber-50 dark:text-amber-400 dark:hover:bg-amber-950"
                        onClick={() => setRevokeTarget(client)}
                      >
                        {t('detail.clients.actions.revoke')}
                      </SecondaryButton>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Section>

      <OttRevealModal open={revealData !== null} onClose={() => setRevealData(null)} data={revealData} />

      <DangerConfirmDialog
        open={revokeTarget !== null}
        onClose={() => setRevokeTarget(null)}
        onConfirm={handleRevokeConfirm}
        title={t('detail.clients.confirm.revoke.title')}
        description={revokeTarget ? t('detail.clients.confirm.revoke.body', { name: revokeTarget.clientName }) : ''}
        confirmLabel={t('detail.clients.confirm.revoke.confirmLabel')}
        cancelLabel={t('detail.clients.confirm.revoke.cancelLabel')}
        busy={revokeMutation.isPending}
      />
    </div>
  );
}
