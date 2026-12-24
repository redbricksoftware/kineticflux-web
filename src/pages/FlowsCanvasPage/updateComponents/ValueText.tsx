import { useState } from 'react';
import { Check, Copy, Eye, EyeOff } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { IconButton } from '@/components/ui';
import { mayHoldSecret, textOf } from './readableValue';

/** A whole value of a step. One that may hold a secret is dots until somebody wants to see it; Copy always takes it as it is (D132). */
export function ValueText({ name, label, value, isSecret = false }: { name: string; label: string; value: unknown; isSecret?: boolean }) {
  const { t } = useTranslation('canvas');
  const mayBeSecret = isSecret || mayHoldSecret(name, value);
  const text = textOf(value);
  const [copied, setCopied] = useState(false);
  const [shown, setShown] = useState(!mayBeSecret);

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch {
      setCopied(false); // the text can still be selected
    }
  }

  return (
    <div className="flex items-start gap-1">
      <div className="min-w-0 flex-1">
        {shown ? (
          // In the tab order, so that the keyboard can scroll it.
          <pre role="region" aria-label={label} tabIndex={0} className="max-h-40 overflow-auto whitespace-pre-wrap break-all font-mono">{text}</pre>
        ) : (
          <span className="font-mono">••••••••</span>
        )}
        {mayBeSecret && <p className="text-[10px]">{t('updateComponents.lost.mayBeSecret')}</p>}
      </div>
      {mayBeSecret && (
        <IconButton type="button" aria-pressed={shown} aria-label={`${t('updateComponents.lost.show')}: ${label}`} onClick={() => setShown(!shown)}>
          {shown ? <EyeOff size={12} /> : <Eye size={12} />}
        </IconButton>
      )}
      <IconButton type="button" onClick={() => void copy()} aria-label={`${copied ? t('input.copied') : t('input.copyToClipboard')}: ${label}`}>
        {copied ? <Check size={12} /> : <Copy size={12} />}
      </IconButton>
    </div>
  );
}
