import { useOrgAssistConfig } from '@/api/assistConfig';

export type AssistUnavailableReason =
  | 'disabled'
  | 'platform_not_configured'
  | 'org_not_configured';

export interface AssistAvailability {
  available: boolean;
  reason: AssistUnavailableReason | null;
}

export function useAssistAvailability(orgId: string | undefined): AssistAvailability {
  const cfg = useOrgAssistConfig(orgId);

  if (!cfg.data) return { available: false, reason: null };

  if (cfg.data.mode === 'DISABLED') return { available: false, reason: 'disabled' };

  if (cfg.data.mode === 'ORG_KEY' && !cfg.data.hasApiKey) {
    return { available: false, reason: 'org_not_configured' };
  }

  // PLATFORM_KEY (with or without hasApiKey signal) is treated as available at
  // hook time. If the platform key is unset, the server returns 503 with
  // assist_platform_not_configured at click-time; the canvas surfaces that then.
  return { available: true, reason: null };
}
