import { useTranslation } from 'react-i18next';
import { Sparkles, Maximize2, Minimize2, RotateCcw, X } from 'lucide-react';
import { useAssistantStore } from '@/stores/assistantStore';
import { postReset } from '@/api/assist';

interface Props {
  orgId: string;
  flowId: string;
}

function formatCostUsd(usd: number): string {
  if (usd >= 1) return `$${usd.toFixed(2)}`;
  return `$${usd.toFixed(4)}`;
}

export function Header({ orgId, flowId }: Props) {
  const { t } = useTranslation('assist');
  const layoutMode = useAssistantStore((s) => s.layoutMode);
  const setLayout = useAssistantStore((s) => s.setLayout);
  const close = useAssistantStore((s) => s.close);
  const setConversation = useAssistantStore((s) => s.setConversation);
  const totalCostUsd = useAssistantStore((s) => s.totalCostUsd);

  const onReset = async () => {
    const c = await postReset(orgId, flowId);
    setConversation(c.id, c.messages);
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
            {t('panel.header.cost', { amount: formatCostUsd(totalCostUsd) })}
          </span>
        )}
        <button
          type="button"
          aria-label={isPanel ? t('panel.header.toFullscreen') : t('panel.header.toPanel')}
          onClick={() => setLayout(isPanel ? 'fullscreen' : 'panel')}
          className="flex h-7 items-center gap-1.5 rounded-md px-2 text-xs font-medium text-muted-fg cursor-pointer transition-colors hover:bg-muted hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {isPanel ? <Maximize2 size={12} /> : <Minimize2 size={12} />}
          <span>{isPanel ? t('panel.header.fullscreen') : t('panel.header.panel')}</span>
        </button>
        <button
          type="button"
          aria-label={t('panel.header.resetAriaLabel')}
          title={t('panel.header.reset')}
          onClick={onReset}
          className="flex h-7 w-7 items-center justify-center rounded-md text-muted-fg cursor-pointer transition-colors hover:bg-muted hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <RotateCcw size={13} />
        </button>
        <button
          type="button"
          aria-label={t('panel.header.closeAriaLabel')}
          onClick={close}
          className="flex h-7 w-7 items-center justify-center rounded-md text-muted-fg cursor-pointer transition-colors hover:bg-muted hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <X size={14} />
        </button>
      </div>
    </div>
  );
}
