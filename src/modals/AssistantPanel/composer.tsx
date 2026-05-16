import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Send } from 'lucide-react';
import { useAssistantStore } from '../../stores/assistantStore';
import { useAssistStream } from './hooks/useAssistStream';

interface Props {
  orgId: string;
  flowId: string;
}

export function Composer({ orgId, flowId }: Props) {
  const { t } = useTranslation('assist');
  const draft = useAssistantStore((s) => s.composerDraft);
  const setComposerDraft = useAssistantStore((s) => s.setComposerDraft);
  const streaming = useAssistantStore((s) => s.streaming);
  const { sendUserText } = useAssistStream(orgId, flowId);
  const disabled = Boolean(streaming?.pendingFormCallId);
  const inputRef = useRef<HTMLInputElement>(null);

  // Focus the input whenever a non-empty draft is written from outside
  // (e.g. the PipelinePane "Ask Assist to fix" button). We watch the
  // draft length transition from 0 → >0 to avoid stealing focus on every
  // keystroke the user types.
  const prevLenRef = useRef(draft.length);
  useEffect(() => {
    const prev = prevLenRef.current;
    prevLenRef.current = draft.length;
    if (prev === 0 && draft.length > 0) {
      inputRef.current?.focus();
    }
  }, [draft.length]);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.trim() || disabled) return;
    const msg = draft;
    setComposerDraft('');
    await sendUserText(msg);
  };

  return (
    <form onSubmit={onSubmit} className="flex gap-2 border-t border-border bg-sidebar-bg p-3">
      <input
        ref={inputRef}
        type="text"
        value={draft}
        onChange={(e) => setComposerDraft(e.target.value)}
        disabled={disabled}
        placeholder={disabled ? t('panel.composer.disabledPlaceholder') : t('panel.composer.askAssist')}
        className="flex-1 rounded-md border border-input bg-bg px-3 py-1.5 text-sm text-fg shadow-sm placeholder:text-muted-fg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
      />
      <button
        type="submit"
        disabled={disabled || !draft.trim()}
        aria-label={t('panel.composer.send')}
        className="inline-flex cursor-pointer items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-fg transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
      >
        <Send size={13} aria-hidden="true" />
        {t('panel.composer.send')}
      </button>
    </form>
  );
}
