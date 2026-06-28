import { useState, useRef, useEffect } from 'react';
import { Copy, Check } from 'lucide-react';
import { useTranslation } from 'react-i18next';

interface Props {
  value: unknown;
  onChange: (v: string) => void;
  /** When true, render disabled (display-only). For computed/auto-generated
   *  values like webhook endpoint URLs. */
  readOnly?: boolean;
  /** When true, show a Copy button next to the textarea. */
  copyButton?: boolean;
  /** HTML placeholder forwarded to the underlying textarea. Used for the
   *  masked-secret hint on the webhook trigger apiKey field. */
  placeholder?: string;
  /** Forwarded to the underlying textarea as aria-label. Used when the field
   *  is rendered outside an associable <label> or role="group" context. */
  'aria-label'?: string;
}

export function MultilineStringInput({ value, onChange, readOnly, copyButton, placeholder, 'aria-label': ariaLabel }: Props) {
  const { t } = useTranslation('canvas');
  const v = typeof value === 'string' ? value : '';
  const [copied, setCopied] = useState(false);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Clear the copy-confirmation timer on unmount to prevent state updates
  // on an unmounted component (W13).
  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) clearTimeout(copyTimerRef.current);
    };
  }, []);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(v);
      setCopied(true);
      copyTimerRef.current = setTimeout(() => setCopied(false), 1500);
    } catch {
      // best-effort — older browsers / strict CSP may refuse clipboard write
    }
  }

  return (
    <div className="relative">
      <textarea
        value={v}
        onChange={(e) => onChange(e.target.value)}
        readOnly={readOnly}
        placeholder={placeholder}
        aria-label={ariaLabel}
        rows={3}
        className={
          'rounded border border-input bg-card-bg text-fg placeholder:text-muted-fg px-2 py-1 text-[11px] font-mono w-full ' +
          (readOnly ? 'bg-muted cursor-text select-all ' : '') +
          (copyButton ? 'pr-8 ' : '')
        }
      />
      {copyButton && (
        <button
          type="button"
          onClick={handleCopy}
          aria-label={copied ? t('input.copied') : t('input.copyToClipboard')}
          className="absolute right-1 top-1 rounded p-1 text-muted-fg hover:bg-muted hover:text-fg"
        >
          {copied ? <Check size={12} /> : <Copy size={12} />}
        </button>
      )}
    </div>
  );
}
