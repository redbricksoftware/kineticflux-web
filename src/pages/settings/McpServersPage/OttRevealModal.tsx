import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FormDialog, PrimaryButton, Banner } from '@/components/ui';
import { LeaveGuard } from '@/components/LeaveGuard';
import { useAlertStore } from '@/stores/alertStore';
import type { McpClientSecretRevealDTO } from '@/api/mcp-servers';

interface Props {
  open: boolean;
  onClose: () => void;
  data: McpClientSecretRevealDTO | null;
}

function CopyBlock({ label, text }: { label: string; text: string }) {
  const { t } = useTranslation('mcp-servers');
  const pushAlert = useAlertStore((s) => s.push);
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      pushAlert({ variant: 'error', title: t('detail.clients.ott.copyFailed') });
    }
  };

  return (
    <div className="mb-4">
      <p className="mb-1.5 text-xs uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
        {label}
      </p>
      <div className="relative rounded-md border border-zinc-200 dark:border-zinc-700 bg-zinc-950 p-3 font-mono text-xs leading-relaxed text-white">
        <pre className="whitespace-pre-wrap break-all">{text}</pre>
        {/* eslint-disable-next-line no-restricted-syntax -- custom bordered copy chip overlaid in the code-block corner; an intent button's `relative` + base padding/colors break the absolute overlay */}
        <button
          type="button"
          onClick={() => void handleCopy()}
          aria-label={t('detail.clients.ott.copyAriaLabel')}
          className="absolute right-2 top-2 rounded border border-zinc-700 px-2 py-0.5 text-xs text-blue-400 hover:bg-zinc-800"
        >
          {copied ? t('detail.clients.ott.copied') : t('detail.clients.ott.copy')}
        </button>
      </div>
    </div>
  );
}

/**
 * One-time reveal of a freshly-minted MCP client secret (program D task 14).
 * Mirrors `AgentsPage/OttRevealModal.tsx`: non-dismissable except via the
 * explicit footer button (`onClose={() => {}}` on the underlying `Dialog` —
 * ESC / backdrop click are inert), because `McpClientSecretRevealDTO.
 * clientSecret` is never retrievable again after this render. The client
 * LIST (`GET /:id/clients` → `McpClientResponseDTO`) never carries a
 * secret — this modal is the ONLY place a client secret is ever displayed.
 */
export function OttRevealModal({ open, onClose, data }: Props) {
  const { t } = useTranslation('mcp-servers');

  if (!data) return null;

  return (
    <FormDialog
      open={open}
      onClose={() => {}}
      title={t('detail.clients.ott.title', { name: data.clientName })}
      size="xl"
      footer={<PrimaryButton onClick={onClose}>{t('detail.clients.ott.done')}</PrimaryButton>}
    >
      <LeaveGuard question={t('detail.clients.ott.leave')} />
      <div className="space-y-4">
        <Banner intent="warning">
          <strong>{t('detail.clients.ott.warning')}</strong>
        </Banner>

        <CopyBlock label={t('detail.clients.ott.clientIdLabel')} text={data.clientId} />
        <CopyBlock label={t('detail.clients.ott.clientSecretLabel')} text={data.clientSecret} />
      </div>
    </FormDialog>
  );
}
