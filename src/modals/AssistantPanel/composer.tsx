import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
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
    <form onSubmit={onSubmit} className="border-t p-3 flex gap-2">
      <input
        ref={inputRef}
        type="text"
        value={draft}
        onChange={(e) => setComposerDraft(e.target.value)}
        disabled={disabled}
        placeholder={disabled ? t('panel.composer.disabledPlaceholder') : t('panel.composer.askAssist')}
        className="flex-1 border rounded px-2 py-1"
      />
      <button
        type="submit"
        disabled={disabled || !draft.trim()}
        className="px-3 py-1 border rounded"
      >
        {t('panel.composer.send')}
      </button>
    </form>
  );
}
