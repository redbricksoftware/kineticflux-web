import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  FormDialog,
  PrimaryButton,
  Banner,
} from '@/components/ui';
import { LeaveGuard } from '@/components/LeaveGuard';
import { useAlertStore } from '@/stores/alertStore';
import type { AgentRegistrationResponseDto } from '@/api/agents';

interface Props {
  open: boolean;
  onClose: () => void;
  data: AgentRegistrationResponseDto | null;
}

function getCloudUrl(): string {
  const envUrl = import.meta.env.VITE_API_BASE_URL as string | undefined;
  if (envUrl && envUrl.startsWith('http')) return envUrl;
  return window.location.origin;
}

export function CopyBlock({ label, text }: { label: string; text: string }) {
  const { t } = useTranslation('settings');
  const pushAlert = useAlertStore((s) => s.push);
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      pushAlert({ variant: 'error', title: t('agents.ott.copyFailed') });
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
          aria-label={t('agents.ott.copyAriaLabel')}
          className="absolute right-2 top-2 rounded border border-zinc-700 px-2 py-0.5 text-xs text-blue-400 hover:bg-zinc-800"
        >
          {copied ? t('agents.ott.copied') : t('agents.ott.copy')}
        </button>
      </div>
    </div>
  );
}

export function OttRevealModal({ open, onClose, data }: Props) {
  const { t } = useTranslation('settings');

  if (!data) return null;

  const cloudUrl = getCloudUrl();

  const registerCmd = [
    'npx @kineticflux/runner agent register \\',
    `  --agent-id ${data.agentId} \\`,
    `  --registration-token ${data.registrationToken} \\`,
    `  --cloud-url ${cloudUrl}`,
  ].join('\n');

  const runCmd = 'npx @kineticflux/runner agent run';

  const expiresAt = new Date(data.registrationTokenExpiresAt);
  const minutesLeft = Math.max(
    0,
    Math.round((expiresAt.getTime() - Date.now()) / 60_000),
  );

  return (
    <FormDialog
      open={open}
      onClose={() => {}}
      title={t('agents.ott.title')}
      size="xl"
      footer={
        <PrimaryButton onClick={onClose}>{t('agents.ott.done')}</PrimaryButton>
      }
    >
      <LeaveGuard question={t('agents.ott.leave')} />
      <div className="space-y-4">
        <Banner intent="warning">
          <strong>{t('agents.ott.warning')}</strong>
        </Banner>

        <CopyBlock label={t('agents.ott.step1')} text={registerCmd} />
        <CopyBlock label={t('agents.ott.step2')} text={runCmd} />

        <p className="text-sm text-zinc-500 dark:text-zinc-400">
          {t('agents.ott.expiry', { minutes: minutesLeft })}
        </p>
      </div>
    </FormDialog>
  );
}
