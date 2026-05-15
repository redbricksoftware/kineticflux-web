import { useTranslation } from 'react-i18next';
import { useAssistantStore } from '@/stores/assistantStore';
import { postReset } from '@/api/assist';
import { formatCostCeil2 } from '@kineticflux/shared-dto/dist/shared/utils/formatCost';

interface Props {
  orgId: string;
  flowId: string;
}

/**
 * Header bar for both PanelShell and FullscreenShell. Owns:
 *   - Total cost label (sum of per-message `costUsd` in the active conversation)
 *   - Layout toggle (panel <-> fullscreen)
 *   - Reset (POST /assist/reset, replaces current conversation)
 *   - Close (sets layoutMode = 'closed')
 */
export function Header({ orgId, flowId }: Props) {
  const { t } = useTranslation('assist');
  const layoutMode = useAssistantStore((s) => s.layoutMode);
  const setLayout = useAssistantStore((s) => s.setLayout);
  const close = useAssistantStore((s) => s.close);
  const totalCostUsd = useAssistantStore((s) => s.totalCostUsd);
  const setConversation = useAssistantStore((s) => s.setConversation);

  const onReset = async () => {
    const c = await postReset(orgId, flowId);
    setConversation(c.id, c.messages);
  };

  return (
    <div className="flex items-center justify-between border-b px-3 py-2">
      <div className="flex items-center gap-2">
        <span className="font-semibold">{t('panel.header.title')}</span>
        <span
          title={t('panel.header.costTitle')}
          className="text-xs text-gray-500"
        >
          {formatCostCeil2(totalCostUsd)}
        </span>
      </div>
      <div className="flex items-center gap-2">
        <button
          type="button"
          className="text-xs underline"
          aria-label={layoutMode === 'panel' ? t('panel.header.toFullscreen') : t('panel.header.toPanel')}
          onClick={() =>
            setLayout(layoutMode === 'panel' ? 'fullscreen' : 'panel')
          }
        >
          {layoutMode === 'panel' ? t('panel.header.fullscreen') : t('panel.header.panel')}
        </button>
        <button
          type="button"
          className="text-xs underline"
          aria-label={t('panel.header.resetAriaLabel')}
          onClick={onReset}
        >
          {t('panel.header.reset')}
        </button>
        <button
          type="button"
          aria-label={t('panel.header.closeAriaLabel')}
          onClick={close}
          className="text-lg leading-none"
        >
          ×
        </button>
      </div>
    </div>
  );
}
