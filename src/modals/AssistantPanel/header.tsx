import { useTranslation } from 'react-i18next';
import { Sparkles, Maximize2, Minimize2, RotateCcw, X } from 'lucide-react';
import { formatCostCeil2 } from '@kineticflux/shared-dto/utils/formatCost';
import { useAssistantStore } from '@/stores/assistantStore';
import { useAlertStore } from '@/stores/alertStore';
import { refusalReasonOf } from '@/lib/httpError';
import { postReset } from '@/api/assist';
import { assistStreamKey, getStreamController } from './hooks/assistStreamRegistry';
import { IconButton, CancelButton } from '@/components/ui';

interface Props {
  orgId: string;
  flowId: string;
}

export function Header({ orgId, flowId }: Props) {
  const { t } = useTranslation('assist');
  const layoutMode = useAssistantStore((s) => s.layoutMode);
  const setLayout = useAssistantStore((s) => s.setLayout);
  const close = useAssistantStore((s) => s.close);
  const setConversation = useAssistantStore((s) => s.setConversation);
  const setStreaming = useAssistantStore((s) => s.setStreaming);
  const totalCostUsd = useAssistantStore((s) => s.totalCostUsd);

  const onReset = async () => {
    // The turn, or the form that waits for an answer, belongs to the conversation that ends.
    getStreamController(assistStreamKey(orgId, flowId))?.abort();
    setStreaming(null);
    try {
      const c = await postReset(orgId, flowId);
      setConversation(c.id, c.messages);
    } catch (err) {
      useAlertStore.getState().push({ variant: 'error', title: t('panel.header.resetFailed'), description: refusalReasonOf(err, t) });
    }
  };

  const isPanel = layoutMode === 'panel';

  return (
    <div className="flex h-11 shrink-0 items-center justify-between border-b border-border bg-sidebar-bg px-3">
      <div className="flex items-center gap-2">
        <Sparkles size={15} className="text-[#0B4B2A] dark:text-primary-fg" aria-hidden="true" />
        <span className="text-sm font-semibold text-fg">{t('panel.header.title')}</span>
      </div>
      <div className="flex items-center gap-0.5">
        {totalCostUsd > 0 && (
          <span className="mr-1 text-xs text-muted-fg tabular-nums">
            {t('panel.header.cost', { amount: formatCostCeil2(totalCostUsd) })}
          </span>
        )}
        <CancelButton
          type="button"
          aria-label={isPanel ? t('panel.header.toFullscreen') : t('panel.header.toPanel')}
          onClick={() => setLayout(isPanel ? 'fullscreen' : 'panel')}
        >
          {isPanel ? <Maximize2 size={12} aria-hidden="true" /> : <Minimize2 size={12} aria-hidden="true" />}
          <span>{isPanel ? t('panel.header.fullscreen') : t('panel.header.panel')}</span>
        </CancelButton>
        <IconButton
          type="button"
          aria-label={t('panel.header.resetAriaLabel')}
          title={t('panel.header.reset')}
          onClick={() => void onReset()}
        >
          <RotateCcw size={13} data-slot="icon" />
        </IconButton>
        <IconButton
          type="button"
          aria-label={t('panel.header.closeAriaLabel')}
          onClick={close}
        >
          <X size={14} data-slot="icon" />
        </IconButton>
      </div>
    </div>
  );
}
