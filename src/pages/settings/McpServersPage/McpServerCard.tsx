import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { McpServerModeENUM } from '@kineticflux/shared-dto/enums/index';
import { CancelButton, DeleteButton, SecondaryButton, StatusBadge, Switch, Text } from '@/components/ui';
import { useAlertStore } from '@/stores/alertStore';
import type { McpServerResponseDTO } from '@/api/mcp-servers';
import { canonicalUrlFor } from './mcpServerUtils';

interface Props {
  server: McpServerResponseDTO;
  canManage: boolean;
  onOpen: (mcpServerId: string) => void;
  onToggleEnabled: (server: McpServerResponseDTO, next: boolean) => void;
  onDelete: (server: McpServerResponseDTO) => void;
}

export function McpServerCard({ server, canManage, onOpen, onToggleEnabled, onDelete }: Props) {
  const { t } = useTranslation('mcp-servers');
  const pushAlert = useAlertStore((s) => s.push);
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(server.canonicalUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      pushAlert({ variant: 'error', title: t('card.copyFailed') });
    }
  };

  return (
    <div
      className={`rounded-lg border p-4 border-zinc-200 dark:border-zinc-700 ${server.isEnabled ? '' : 'opacity-60'}`}
    >
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0 flex-1">
          <div className="mb-1 flex flex-wrap items-center gap-2">
            {/* eslint-disable-next-line no-restricted-syntax -- card title doubles as the open-detail affordance; button (not a route Link) since navigation is relative and owned by the parent page */}
            <button
              type="button"
              onClick={() => onOpen(server.mcpServerId)}
              className="truncate text-sm font-semibold text-zinc-950 hover:underline dark:text-white"
            >
              {server.name}
            </button>
            <StatusBadge intent={server.mode === McpServerModeENUM.ALL_EXCEPT ? 'warning' : 'neutral'}>
              {t(`mode.${server.mode}`)}
            </StatusBadge>
          </div>

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-500 dark:text-zinc-400">
            <span>
              {t('card.slugLabel')}:{' '}
              <code className="rounded bg-zinc-100 dark:bg-zinc-800 px-1.5 py-0.5 text-purple-700 dark:text-purple-400">
                {server.slug}
              </code>
            </span>
            <span className="flex items-center gap-1">
              <code className="rounded bg-zinc-100 dark:bg-zinc-800 px-1.5 py-0.5">
                {canonicalUrlFor(server)}
              </code>
              <CancelButton
                type="button"
                onClick={() => void handleCopy()}
                aria-label={t('card.copyAriaLabel')}
                className="text-xs text-blue-600"
              >
                {copied ? t('card.copied') : t('card.copy')}
              </CancelButton>
            </span>
            <span>{t('card.toolCount', { count: server.toolCount })}</span>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-3">
          <Switch
            checked={server.isEnabled}
            onChange={(next) => onToggleEnabled(server, next)}
            aria-label={t('card.enabledAria', { name: server.name })}
            disabled={!canManage}
          />
          <SecondaryButton onClick={() => onOpen(server.mcpServerId)}>{t('card.open')}</SecondaryButton>
          {canManage && (
            <DeleteButton onClick={() => onDelete(server)}>{t('card.delete')}</DeleteButton>
          )}
        </div>
      </div>
      {server.description && (
        <Text className="mt-2 text-xs text-zinc-500 dark:text-zinc-400">{server.description}</Text>
      )}
    </div>
  );
}
