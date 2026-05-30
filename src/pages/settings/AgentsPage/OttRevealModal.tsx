import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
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

function CopyBlock({ label, text }: { label: string; text: string }) {
  const { t } = useTranslation('settings');
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    await navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="mb-4">
      <p className="mb-1.5 text-xs uppercase tracking-wider text-muted-fg">
        {label}
      </p>
      <div className="relative rounded-md border border-border bg-black p-3 font-mono text-xs leading-relaxed text-fg">
        <pre className="whitespace-pre-wrap break-all">{text}</pre>
        <button
          type="button"
          onClick={handleCopy}
          className="absolute right-2 top-2 rounded border border-border px-2 py-0.5 text-xs text-blue-400 hover:bg-muted"
        >
          {copied ? t('agents.ott.copied') : '📋 Copy'}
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
    <Dialog open={open} onOpenChange={() => {}}>
      <DialogContent
        className="sm:max-w-lg"
        onPointerDownOutside={(e) => e.preventDefault()}
        onEscapeKeyDown={(e) => e.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle>{t('agents.ott.title')}</DialogTitle>
        </DialogHeader>

        <div className="rounded-lg border border-amber-700 bg-amber-950/50 p-3">
          <p className="text-sm text-amber-300">
            {t('agents.warningIcon')} <strong>{t('agents.ott.warning')}</strong>
          </p>
        </div>

        <CopyBlock label={t('agents.ott.step1')} text={registerCmd} />
        <CopyBlock label={t('agents.ott.step2')} text={runCmd} />

        <p className="text-sm text-muted-fg">
          {t('agents.ott.expiry', { minutes: minutesLeft })}
        </p>

        <DialogFooter>
          <Button onClick={onClose}>{t('agents.ott.done')}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
