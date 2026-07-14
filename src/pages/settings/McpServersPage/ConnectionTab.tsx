import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { Section, Subheading, Banner, CancelButton } from '@/components/ui';
import { useAlertStore } from '@/stores/alertStore';
import type { McpServerDetailResponseDTO } from '@/api/mcp-servers';
import { prmUrlFor, claudeCodeCommandFor } from './mcpServerUtils';

interface Props {
  server: McpServerDetailResponseDTO;
}

const SETUP_CLIENTS = ['claudeAi', 'claudeDesktop', 'chatgpt', 'gemini'] as const;

function CopyRow({ value, ariaLabel }: { value: string; ariaLabel: string }) {
  const { t } = useTranslation('mcp-servers');
  const pushAlert = useAlertStore((s) => s.push);
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      pushAlert({ variant: 'error', title: t('card.copyFailed') });
    }
  };

  return (
    <div className="flex items-center gap-2">
      <code className="min-w-0 flex-1 break-all rounded bg-zinc-100 px-2 py-1.5 text-xs dark:bg-zinc-800">
        {value}
      </code>
      <CancelButton
        type="button"
        onClick={() => void handleCopy()}
        aria-label={ariaLabel}
        className="shrink-0 text-xs text-blue-600"
      >
        {copied ? t('card.copied') : t('card.copy')}
      </CancelButton>
    </div>
  );
}

function ClientSetupCard({ t, setupKey }: { t: TFunction; setupKey: (typeof SETUP_CLIENTS)[number] }) {
  return (
    <div className="rounded-lg border border-zinc-200 p-4 dark:border-zinc-700">
      <Subheading level={3} className="mb-2">
        {t(`detail.connection.setup.${setupKey}.title`)}
      </Subheading>
      <ol className="list-decimal space-y-1 pl-5 text-sm text-zinc-700 dark:text-zinc-300">
        <li>{t(`detail.connection.setup.${setupKey}.step1`)}</li>
        <li>{t(`detail.connection.setup.${setupKey}.step2`)}</li>
        <li>{t(`detail.connection.setup.${setupKey}.step3`)}</li>
      </ol>
    </div>
  );
}

/**
 * Detail-page Connection tab (program D task 14, spec §10) — the canonical
 * transport URL, per-client setup instructions for the five MCP clients
 * named in the spec (claude.ai custom connector, Claude Desktop, ChatGPT
 * connector, Gemini, Claude Code CLI), and the PRM discovery URL as a
 * debugging aid. Read-only — no mutations, so no `canManage` gating.
 */
export function ConnectionTab({ server }: Props) {
  const { t } = useTranslation('mcp-servers');
  const prmUrl = prmUrlFor(server);
  const claudeCodeCmd = claudeCodeCommandFor(server);

  return (
    <div className="space-y-8">
      <Section title={t('detail.connection.canonicalUrl.label')}>
        <p className="mb-2 text-sm text-zinc-500 dark:text-zinc-400">
          {t('detail.connection.canonicalUrl.description')}
        </p>
        <CopyRow value={server.canonicalUrl} ariaLabel={t('card.copyAriaLabel')} />
      </Section>

      <Section title={t('detail.connection.setup.title')}>
        <div className="space-y-4">
          {SETUP_CLIENTS.map((setupKey) => (
            <ClientSetupCard key={setupKey} t={t} setupKey={setupKey} />
          ))}

          <div className="rounded-lg border border-zinc-200 p-4 dark:border-zinc-700">
            <Subheading level={3} className="mb-2">
              {t('detail.connection.setup.claudeCode.title')}
            </Subheading>
            <p className="mb-2 text-sm text-zinc-700 dark:text-zinc-300">
              {t('detail.connection.setup.claudeCode.step1')}
            </p>
            <CopyRow value={claudeCodeCmd} ariaLabel={t('detail.connection.setup.claudeCode.copyAriaLabel')} />
            <p className="mt-2 text-sm text-zinc-700 dark:text-zinc-300">
              {t('detail.connection.setup.claudeCode.step2')}
            </p>
          </div>
        </div>
      </Section>

      <Section title={t('detail.connection.prm.title')}>
        <Banner intent="info">{t('detail.connection.prm.description')}</Banner>
        <div className="mt-3">
          <CopyRow value={prmUrl} ariaLabel={t('detail.connection.prm.copyAriaLabel')} />
        </div>
      </Section>
    </div>
  );
}
