import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useAssistantStore } from '../../stores/assistantStore';
import { useAssistStream } from './hooks/useAssistStream';

interface Props {
  orgId: string;
  flowId: string;
}

export function Composer({ orgId, flowId }: Props) {
  const { t } = useTranslation('assist');
  const [text, setText] = useState('');
  const streaming = useAssistantStore((s) => s.streaming);
  const { sendUserText } = useAssistStream(orgId, flowId);
  const disabled = Boolean(streaming?.pendingFormCallId);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim() || disabled) return;
    const msg = text;
    setText('');
    await sendUserText(msg);
  };

  return (
    <form onSubmit={onSubmit} className="border-t p-3 flex gap-2">
      <input
        type="text"
        value={text}
        onChange={(e) => setText(e.target.value)}
        disabled={disabled}
        placeholder={disabled ? t('panel.composer.disabledPlaceholder') : t('panel.composer.askAssist')}
        className="flex-1 border rounded px-2 py-1"
      />
      <button
        type="submit"
        disabled={disabled || !text.trim()}
        className="px-3 py-1 border rounded"
      >
        {t('panel.composer.send')}
      </button>
    </form>
  );
}
