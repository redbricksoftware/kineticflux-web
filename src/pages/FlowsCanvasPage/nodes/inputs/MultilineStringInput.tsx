import { useState, useRef, useEffect } from 'react';
import { Copy, Check, Eye, EyeOff } from 'lucide-react';
import { useTranslation } from 'react-i18next';

interface Props {
  value: unknown;
  onChange: (v: string) => void;
  /** When true, render disabled (display-only). For computed/auto-generated
   *  values like webhook endpoint URLs. */
  readOnly?: boolean;
  /** When true, show a Copy button next to the textarea. */
  copyButton?: boolean;
  /** When true, mask non-empty values behind bullets with Show/Hide and Copy controls. */
  maskedSecret?: boolean;
  /** Called when the user reveals a masked secret. */
  onReveal?: () => void;
  /** Called when the user copies the value. */
  onCopy?: () => void;
  /** HTML placeholder forwarded to the underlying textarea. Used for the
   *  masked-secret hint on the webhook trigger apiKey field. */
  placeholder?: string;
  /** Forwarded to the underlying textarea as aria-label. Used when the field
   *  is rendered outside an associable <label> or role="group" context. */
  'aria-label'?: string;
}

export function MultilineStringInput({
  value,
  onChange,
  readOnly,
  copyButton,
  maskedSecret,
  onReveal,
  onCopy,
  placeholder,
  'aria-label': ariaLabel,
}: Props) {
  const { t } = useTranslation('canvas');
  const v = typeof value === 'string' ? value : '';
  const [copied, setCopied] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Clear the copy-confirmation timer on unmount to prevent state updates
  // on an unmounted component (W13).
  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) clearTimeout(copyTimerRef.current);
    };
  }, []);

  const canMask = Boolean(maskedSecret && v.length > 0);
  const displayValue = canMask && !revealed ? '•'.repeat(Math.min(v.length, 24)) : v;

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(v);
      setCopied(true);
      onCopy?.();
      copyTimerRef.current = setTimeout(() => setCopied(false), 1500);
    } catch {
      // best-effort — older browsers / strict CSP may refuse clipboard write
    }
  }

  function handleToggleReveal() {
    setRevealed((prev) => {
      const next = !prev;
      if (next) onReveal?.();
      return next;
    });
  }

  const rightPad = copyButton && canMask ? 'pr-14 ' : copyButton || canMask ? 'pr-8 ' : '';

  return (
    <div className="relative">
      <textarea
        value={displayValue}
        onChange={(e) => onChange(e.target.value)}
        readOnly={readOnly || (canMask && !revealed)}
        placeholder={placeholder}
        aria-label={ariaLabel}
        rows={canMask && !revealed ? 1 : 3}
        className={
          'rounded border border-input bg-card-bg text-fg placeholder:text-muted-fg px-2 py-1 text-[11px] font-mono w-full ' +
          (readOnly ? 'bg-muted cursor-text select-all ' : '') +
          rightPad
        }
      />
      {(canMask || copyButton) && (
        <div className="absolute right-1 top-1 flex items-center gap-0.5">
          {canMask && (
            <button
              type="button"
              onClick={handleToggleReveal}
              aria-label={revealed ? t('input.hideSecret') : t('input.showSecret')}
              aria-pressed={revealed}
              className="rounded p-1 text-muted-fg hover:bg-muted hover:text-fg"
            >
              {revealed ? <EyeOff size={12} /> : <Eye size={12} />}
            </button>
          )}
          {copyButton && (
            <button
              type="button"
              onClick={handleCopy}
              aria-label={copied ? t('input.copied') : t('input.copyToClipboard')}
              className="rounded p-1 text-muted-fg hover:bg-muted hover:text-fg"
            >
              {copied ? <Check size={12} /> : <Copy size={12} />}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
