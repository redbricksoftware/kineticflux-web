import { Sparkles } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useAssistantStore } from '@/stores/assistantStore';
import { useAlertStore } from '@/stores/alertStore';
import { useAssistAvailability } from '@/hooks/useAssistAvailability';
import { useActiveOrgId } from '@/auth/useActiveOrgId';

/**
 * Toggle button for the Assist side panel. Lives inside the existing canvas
 * toolbar group (alongside Run / Save / Save-as-Template). Visibility gating
 * (FLOW_EDIT) is performed by the parent toolbar, matching how the canvas
 * page already gates Save/Run via `useAuthStore.hasPermission`.
 *
 * Availability is gated via `useAssistAvailability`: if the org's assist mode
 * is DISABLED or unconfigured, the button is rendered disabled with a tooltip
 * and a toast on click.
 */
export function AssistToggleButton() {
  const { t } = useTranslation('canvas');
  const layoutMode = useAssistantStore((s) => s.layoutMode);
  const open = useAssistantStore((s) => s.open);
  const close = useAssistantStore((s) => s.close);
  const push = useAlertStore((s) => s.push);
  const orgId = useActiveOrgId();
  const { available, reason } = useAssistAvailability(orgId ?? undefined);
  const isOpen = layoutMode !== 'closed';

  const COPY: Record<string, string> = {
    disabled: t('assist.disabled'),
    platform_not_configured: t('assist.platformNotConfigured'),
    org_not_configured: t('assist.orgNotConfigured'),
  };

  const tooltipText = available
    ? t('assist.toggle')
    : (reason ? (COPY[reason] ?? t('assist.unavailable')) : t('assist.unavailable'));

  return (
    // eslint-disable-next-line no-restricted-syntax -- aria-pressed toggle with available/unavailable/open 3-way className; no intent toggle variant exists
    <button
      type="button"
      aria-pressed={isOpen}
      aria-label={t('assist.toggle')}
      title={tooltipText}
      data-testid="assist-toggle-button"
      onClick={() => {
        if (!available) {
          push({ variant: 'info', title: (reason && COPY[reason]) || t('assist.unavailable') });
          return;
        }
        if (isOpen) close(); else open('panel');
      }}
      className={`rounded-md border border-border px-2 py-1.5 text-sm font-medium ${available ? 'hover:bg-accent' : 'opacity-50 cursor-not-allowed'} ${isOpen ? 'bg-muted text-fg' : 'bg-background text-foreground'}`}
    >
      <Sparkles className="h-4 w-4" />
    </button>
  );
}
