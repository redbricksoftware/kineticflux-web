import { useEffect, useEffectEvent, useState } from 'react';
import { useBlocker } from 'react-router';
import { useTranslation } from 'react-i18next';
import { isAnswered, useBeforeUnloadGuard } from '@/hooks/useUnsavedChangesGuard';
import { useAlertStore } from '@/stores/alertStore';
import { CancelButton, SecondaryButton, PrimaryButton, Checkbox, Field, Input, Label } from '@/components/ui';

interface Props {
  token?: string;
  shares: string[];
  threshold: number;
  totalShares: number;
  holderHints: string[];
  onDone: () => void;
  /** Optional notice (e.g., recover-no-shares warning). */
  notice?: string;
  /** Done only with the new token typed in again. */
  retype?: {
    /** Asks svc whether it opens the vault. Without it, svc checks the token in what onDone starts. */
    verify?: (token: string) => Promise<boolean>;
    /** Why the last `verify` was not a yes. */
    problem?: string | null;
  };
  /** The page is left although the values are not saved, or not checked. */
  onLeave?: () => void;
}

export function OneTimeSecretsDisplay({
  token,
  shares,
  threshold,
  totalShares,
  holderHints,
  onDone,
  notice,
  retype,
  onLeave,
}: Props) {
  const { t } = useTranslation('vault');
  const pushAlert = useAlertStore((s) => s.push);
  const [confirmed, setConfirmed] = useState(false);
  const [copiedRow, setCopiedRow] = useState<string | null>(null);
  const [typed, setTyped] = useState('');
  const [checking, setChecking] = useState(false);
  const [isOther, setIsOther] = useState(false);
  // svc did not confirm the token: there must be a way out that is not a success.
  const [mayLeaveUnchecked, setMayLeaveUnchecked] = useState(false);
  const hasSecrets = !!token || shares.length > 0;
  const saved = confirmed || !hasSecrets;
  const question = saved ? t('oneTime.retype.leave') : t('oneTime.beforeUnload');

  // beforeunload warning while this component is mounted
  useBeforeUnloadGuard(hasSecrets || !!retype, question);

  // Block in-app navigation while secrets are visible and user has not confirmed.
  const blocker = useBlocker(() => !isAnswered() && (!saved || !!retype));

  const leave = useEffectEvent(() => onLeave?.());
  useEffect(() => {
    if (blocker.state !== 'blocked') return;
    const ok = window.confirm(question);
    if (ok) {
      leave();
      blocker.proceed?.();
    } else blocker.reset?.();
  }, [blocker, question]);

  if (!hasSecrets && !retype) return null;

  async function finish() {
    if (!saved || checking) return;
    if (retype) {
      // Compared here first: svc counts each wrong token towards a lockout.
      const other = !!token && typed !== token;
      setIsOther(other);
      if (other) return;
      if (retype.verify) {
        setChecking(true);
        const opens = await retype.verify(typed);
        setChecking(false);
        if (!opens) {
          setMayLeaveUnchecked(true);
          return;
        }
      }
    }
    onDone();
  }

  const checkError = isOther ? t('oneTime.retype.mismatch') : retype?.problem;
  const canFinish = saved && !checking && (!retype || typed.length > 0);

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
      {hasSecrets && (
        <div role="alert" className="rounded border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-900 dark:border-red-900 dark:bg-red-950 dark:text-red-200">
          <div className="font-semibold">{t('oneTime.heading')}</div>
          <div>{t('oneTime.subheading')}</div>
        </div>
      )}

      {token && (
        <div className="rounded border border-border p-3">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium">{t('oneTime.tokenLabel')}</span>
            <CancelButton
              type="button"
              onClick={() => copy(token, 'token')}
              className="text-xs text-blue-600 dark:text-blue-400"
            >
              {copiedRow === 'token' ? t('oneTime.copied') : t('oneTime.copy')}
            </CancelButton>
          </div>
          <pre className="mt-2 break-all rounded bg-muted p-2 font-mono text-xs text-fg">{token}</pre>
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
              className="text-xs text-blue-600 dark:text-blue-400"
            >
              {copiedRow === 'all' ? t('oneTime.copied') : t('oneTime.copy')}
            </CancelButton>
          </div>
          {/* All shares in a single block — easier to drag-select + copy in one
              motion than 5 separate boxes. Each labelled inline with index +
              optional holder hint. See meta task #32. */}
          <pre className="break-all rounded border border-border bg-muted p-3 font-mono text-xs text-fg whitespace-pre-wrap select-text">
{shares.map((share, i) => {
  const label = `# share ${i + 1} of ${totalShares}${holderHints[i] ? ` · ${holderHints[i]}` : ''}`;
  return `${label}\n${share}${i < shares.length - 1 ? '\n\n' : ''}`;
}).join('')}
          </pre>
          {/* web-35-F4: warn before download that the file is unencrypted plaintext */}
          <div
            role="alert"
            className="rounded border border-yellow-300 bg-yellow-50 px-3 py-2 text-xs text-yellow-900 dark:border-yellow-900 dark:bg-yellow-950 dark:text-yellow-200"
          >
            {t('oneTime.downloadWarning')}
          </div>
          <div className="flex">
            <SecondaryButton
              type="button"
              onClick={downloadTxt}
              className="rounded border border-border px-3 py-1 text-xs"
            >
              {t('oneTime.download')}
            </SecondaryButton>
          </div>
        </div>
      )}

      {notice && (
        <div className="rounded border border-yellow-300 bg-yellow-50 px-3 py-2 text-sm text-yellow-900 dark:border-yellow-900 dark:bg-yellow-950 dark:text-yellow-200">
          {notice}
        </div>
      )}

      {retype && (
        <form onSubmit={(e) => { e.preventDefault(); void finish(); }} className="space-y-1">
          <Field>
            <Label>{t('oneTime.retype.label')}</Label>
            <Input type="password" autoComplete="new-password" value={typed} onChange={(e) => setTyped(e.target.value)} />
          </Field>
          {checkError && <div role="alert" className="text-xs text-red-600 dark:text-red-400">{checkError}</div>}
        </form>
      )}

      {hasSecrets && (
        <Field className="flex items-start gap-2 pt-2">
          <Checkbox
            checked={confirmed}
            onChange={(checked) => setConfirmed(checked)}
            className="mt-1"
          />
          <Label>{t('oneTime.checkboxLabel')}</Label>
        </Field>
      )}

      <div className="flex justify-end gap-2">
        {mayLeaveUnchecked && (
          <CancelButton type="button" disabled={checking} onClick={() => { if (window.confirm(question)) onDone(); }}>
            {t('oneTime.retype.closeUnchecked')}
          </CancelButton>
        )}
        <PrimaryButton
          type="button"
          disabled={!canFinish}
          aria-disabled={!canFinish}
          onClick={() => { void finish(); }}
          className="rounded bg-zinc-900 px-4 py-2 text-sm text-white disabled:bg-zinc-300"
        >
          {t('wizard.common.done')}
        </PrimaryButton>
      </div>
    </div>
  );
}
