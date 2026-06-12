import { useEffect, useState } from 'react';
import { useBlocker } from 'react-router';
import { useTranslation } from 'react-i18next';
import { useAlertStore } from '@/stores/alertStore';
import { CancelButton, SecondaryButton, PrimaryButton, Checkbox } from '@/components/ui';

interface Props {
  token?: string;
  shares: string[];
  threshold: number;
  totalShares: number;
  holderHints: string[];
  onDone: () => void;
  /** Optional notice (e.g., recover-no-shares warning). */
  notice?: string;
}

export function OneTimeSecretsDisplay({
  token,
  shares,
  threshold,
  totalShares,
  holderHints,
  onDone,
  notice,
}: Props) {
  const { t } = useTranslation('vault');
  const pushAlert = useAlertStore((s) => s.push);
  const [confirmed, setConfirmed] = useState(false);
  const [copiedRow, setCopiedRow] = useState<string | null>(null);
  const hasSecrets = !!token || shares.length > 0;

  // beforeunload warning while this component is mounted
  useEffect(() => {
    if (!hasSecrets) return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = t('oneTime.beforeUnload');
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [hasSecrets, t]);

  // Block in-app navigation while secrets are visible and user has not confirmed.
  const blocker = useBlocker(() => hasSecrets && !confirmed);

  useEffect(() => {
    if (blocker.state !== 'blocked') return;
    const ok = window.confirm(t('oneTime.beforeUnload'));
    if (ok) blocker.proceed?.();
    else blocker.reset?.();
  }, [blocker, t]);

  if (!hasSecrets) return null;

  async function copy(value: string, key: string) {
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      // Clipboard can reject (permission denied, insecure context). Surface a
      // localized toast and leave copiedRow untouched so the user is not falsely
      // told it copied before this one-shot reveal closes.
      pushAlert({ variant: 'error', title: t('oneTime.copyFailed') });
      return;
    }
    setCopiedRow(key);
    setTimeout(() => setCopiedRow((c) => (c === key ? null : c)), 5000);
  }

  function copyAll() {
    void copy(shares.join('\n'), 'all');
  }

  function downloadTxt() {
    const ts = new Date().toISOString();
    const lines: string[] = [];
    if (token) {
      lines.push('# Organization vault token', token, '');
    }
    if (shares.length) {
      lines.push(`# Recovery shares (${threshold}-of-${totalShares})`);
      shares.forEach((s, i) => {
        if (holderHints[i]) lines.push(`# ${holderHints[i]}`);
        lines.push(`# share ${i + 1} of ${totalShares}`, s, '');
      });
    }
    const blob = new Blob([lines.join('\n')], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `vault-secrets-${ts}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-4" data-testid="one-time-secrets-display">
      <div role="alert" className="rounded border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-900">
        <div className="font-semibold">{t('oneTime.heading')}</div>
        <div>{t('oneTime.subheading')}</div>
      </div>

      {token && (
        <div className="rounded border border-zinc-200 p-3">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium">{t('oneTime.tokenLabel')}</span>
            <CancelButton
              type="button"
              onClick={() => copy(token, 'token')}
              className="text-xs text-blue-600"
            >
              {copiedRow === 'token' ? t('oneTime.copied') : t('oneTime.copy')}
            </CancelButton>
          </div>
          <pre className="mt-2 break-all rounded bg-zinc-50 p-2 font-mono text-xs">{token}</pre>
        </div>
      )}

      {shares.length > 0 && (
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium">
              {t('oneTime.shares', { threshold, total: totalShares })}
            </span>
            <CancelButton
              type="button"
              onClick={copyAll}
              className="text-xs text-blue-600"
            >
              {copiedRow === 'all' ? t('oneTime.copied') : t('oneTime.copy')}
            </CancelButton>
          </div>
          {/* All shares in a single block — easier to drag-select + copy in one
              motion than 5 separate boxes. Each labelled inline with index +
              optional holder hint. See meta task #32. */}
          <pre className="break-all rounded border border-zinc-200 bg-zinc-50 p-3 font-mono text-xs whitespace-pre-wrap select-text">
{shares.map((share, i) => {
  const label = `# share ${i + 1} of ${totalShares}${holderHints[i] ? ` · ${holderHints[i]}` : ''}`;
  return `${label}\n${share}${i < shares.length - 1 ? '\n\n' : ''}`;
}).join('')}
          </pre>
          {/* web-35-F4: warn before download that the file is unencrypted plaintext */}
          <div
            role="alert"
            className="rounded border border-yellow-300 bg-yellow-50 px-3 py-2 text-xs text-yellow-900"
          >
            {t('oneTime.downloadWarning')}
          </div>
          <div className="flex">
            <SecondaryButton
              type="button"
              onClick={downloadTxt}
              className="rounded border border-zinc-300 px-3 py-1 text-xs"
            >
              {t('oneTime.download')}
            </SecondaryButton>
          </div>
        </div>
      )}

      {notice && (
        <div className="rounded border border-yellow-300 bg-yellow-50 px-3 py-2 text-sm text-yellow-900">
          {notice}
        </div>
      )}

      <label className="flex items-start gap-2 pt-2 text-sm">
        <Checkbox
          checked={confirmed}
          onChange={(checked) => setConfirmed(checked)}
          className="mt-1"
        />
        <span>{t('oneTime.checkboxLabel')}</span>
      </label>

      <div className="flex justify-end">
        <PrimaryButton
          type="button"
          disabled={!confirmed}
          aria-disabled={!confirmed}
          onClick={onDone}
          className="rounded bg-zinc-900 px-4 py-2 text-sm text-white disabled:bg-zinc-300"
        >
          {t('wizard.common.done')}
        </PrimaryButton>
      </div>
    </div>
  );
}
