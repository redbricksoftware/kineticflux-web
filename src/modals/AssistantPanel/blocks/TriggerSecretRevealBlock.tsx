import { useState, useRef, useEffect } from 'react';
import { Copy, Check } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { IconButton } from '@/components/ui';
import { useUnsavedWork } from '@/lib/unsavedWork';

interface Props {
  componentId: string;
  /** Plaintext present only for the live reveal; absent on the reloaded marker. */
  signingSecret?: string;
}

/**
 * Renders a one-time signing-secret reveal card inside the Assist panel.
 *
 * SECURITY INVARIANT:
 *  - `signingSecret` is present ONLY for the in-memory live `trigger-secret`
 *    block (received via SSE side channel). It is NEVER persisted by the web
 *    app and NEVER sent to the LLM.
 *  - On reload the server sends the plaintext-free `trigger-secret-delivered`
 *    block, which renders this component without a `signingSecret` prop —
 *    showing only the muted "shown once" note.
 */
export function TriggerSecretRevealBlock({ componentId: _componentId, signingSecret }: Props) {
  const { t } = useTranslation('assist');
  useUnsavedWork(!!signingSecret);
  const [copied, setCopied] = useState(false);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) clearTimeout(copyTimerRef.current);
    };
  }, []);

  async function handleCopy() {
    if (!signingSecret) return;
    try {
      await navigator.clipboard.writeText(signingSecret);
      setCopied(true);
      copyTimerRef.current = setTimeout(() => setCopied(false), 1500);
    } catch {
      // best-effort — older browsers / strict CSP may refuse clipboard write
    }
  }

  return (
    <div className="rounded border border-border bg-muted/40 p-3 text-sm">
      <p className="font-medium">{t('panel.triggerSecret.title')}</p>
      {signingSecret ? (
        <>
          <p className="mt-1 text-xs text-muted-foreground">{t('panel.triggerSecret.body')}</p>
          <div className="mt-2 flex items-start gap-2">
            <code className="flex-1 break-all rounded bg-background px-2 py-1 font-mono text-xs">
              {signingSecret}
            </code>
            <IconButton
              type="button"
              onClick={handleCopy}
              aria-label={copied ? t('panel.triggerSecret.copied') : t('panel.triggerSecret.copy')}
              className="rounded p-1 text-muted-fg hover:bg-muted hover:text-fg"
            >
              {copied ? <Check size={14} /> : <Copy size={14} />}
            </IconButton>
          </div>
        </>
      ) : (
        <p className="mt-1 text-xs text-muted-foreground">{t('panel.triggerSecret.delivered')}</p>
      )}
    </div>
  );
}
