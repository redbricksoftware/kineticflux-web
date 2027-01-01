import { useState, useRef, useEffect } from 'react';
import { Copy, Check } from 'lucide-react';
import { useTranslation } from 'react-i18next';

interface Props {
  value: unknown;
  onChange: (v: string) => void;
  readOnly?: boolean;
  copyButton?: boolean;
  placeholder?: string;
}

export function StringInput({ value, onChange, readOnly, copyButton, placeholder }: Props) {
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
      // best-effort
    }
  }

  return (
    <div className="relative">
      <input
        type="text"
        value={v}
        onChange={(e) => onChange(e.target.value)}
        readOnly={readOnly}
        placeholder={placeholder}
        className={
          'rounded border border-input bg-card-bg text-fg placeholder:text-muted-fg px-2 py-1 text-[11px] w-full ' +
          (readOnly ? 'bg-muted cursor-text select-all ' : '') +
          (copyButton ? 'pr-7 ' : '')
        }
      />
      {copyButton && (
        <button
          type="button"
          onClick={handleCopy}
          aria-label={copied ? t('input.copied') : t('input.copyToClipboard')}
          className="absolute right-1 top-1/2 -translate-y-1/2 rounded p-0.5 text-muted-fg hover:bg-muted hover:text-fg"
        >
          {copied ? <Check size={11} /> : <Copy size={11} />}
        </button>
      )}
    </div>
  );
}
