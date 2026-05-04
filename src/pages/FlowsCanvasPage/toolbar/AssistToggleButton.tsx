import { Sparkles } from 'lucide-react';
import { useAssistantStore } from '@/stores/assistantStore';
import { useAlertStore } from '@/stores/alertStore';
import { useAssistAvailability } from '@/hooks/useAssistAvailability';
import { useActiveOrgId } from '@/auth/useActiveOrgId';

const COPY: Record<string, string> = {
  disabled: 'Assist is disabled for your organization. Contact your admin to enable it.',
  platform_not_configured: "Assist hasn't been configured by a platform admin yet.",
  org_not_configured: 'Assist is enabled but no API key is set. Contact your admin.',
};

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
  const layoutMode = useAssistantStore((s) => s.layoutMode);
  const open = useAssistantStore((s) => s.open);
  const close = useAssistantStore((s) => s.close);
  const push = useAlertStore((s) => s.push);
  const orgId = useActiveOrgId();
  const { available, reason } = useAssistAvailability(orgId ?? undefined);
  const isOpen = layoutMode !== 'closed';

  const tooltipText = available
    ? 'Toggle Assist'
    : (reason ? COPY[reason] : 'Assist unavailable');

  return (
    <button
      type="button"
      aria-pressed={isOpen}
      aria-label="Toggle Assist"
      title={tooltipText}
      data-testid="assist-toggle-button"
      onClick={() => {
        if (!available) {
          push({ variant: 'info', title: (reason && COPY[reason]) || 'Assist is unavailable.' });
          return;
        }
        if (isOpen) close(); else open('panel');
      }}
      className={`rounded-md border border-border px-2 py-1.5 text-sm font-medium ${available ? 'hover:bg-accent' : 'opacity-50 cursor-not-allowed'} ${isOpen ? 'bg-zinc-100 text-zinc-900' : 'bg-background text-foreground'}`}
    >
      <Sparkles className="h-4 w-4" />
    </button>
  );
}
