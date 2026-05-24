import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Settings } from 'lucide-react';
import { PermissionENUM } from '@kineticflux/shared-dto/dist/shared/enums';
import type { FlowGraph } from '@kineticflux/shared-dto/dist/runs/flow.entity';
import { useAuthStore } from '@/auth/authStore';
import { ProServiceQuoteSubmitModal } from '@/components/proServiceQuote/ProServiceQuoteSubmitModal';
import { SettingsDrawer } from '@/pages/FlowsCanvasPage/toolbar/SettingsDrawer/SettingsDrawer';

export interface RunSnapshotToolbarProps {
  orgId: string;
  flowId: string;
  flowName: string;
  flowDeleted: boolean;
  flowDataForEstimate: FlowGraph;
  publishedVersionId: string | null;
  draftVersionId: string | null;
  hasCostBearing: boolean;
  activeVersionId?: string;
}

export function RunSnapshotToolbar(props: RunSnapshotToolbarProps) {
  const { t } = useTranslation('runs');
  const hasPermission = useAuthStore((s) => s.hasPermission);
  const [proOpen, setProOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const canSubmitProService = hasPermission(props.orgId, PermissionENUM.PRO_SERVICE_QUOTE_SUBMIT);
  const showProService = canSubmitProService && !props.flowDeleted;

  return (
    <div className="flex items-center justify-end gap-2 border-b border-border bg-card-bg px-4 py-2">
      {showProService && (
        <button
          type="button"
          aria-label={t('snapshotToolbar.requestProServices')}
          data-testid="run-snapshot-request-pro-services"
          onClick={() => setProOpen(true)}
          className="rounded-md border border-border bg-background px-3 py-1.5 text-sm font-medium text-foreground hover:bg-accent"
        >
          {t('snapshotToolbar.requestProServices')}
        </button>
      )}
      <button
        type="button"
        aria-label={t('snapshotToolbar.settings')}
        data-testid="run-snapshot-settings"
        onClick={() => setSettingsOpen(true)}
        className="rounded-md border border-border bg-background px-2 py-1.5 text-sm font-medium text-foreground hover:bg-accent"
      >
        <Settings size={14} />
      </button>

      {showProService && (
        <ProServiceQuoteSubmitModal
          open={proOpen}
          orgId={props.orgId}
          flowId={props.flowId}
          onClose={() => setProOpen(false)}
          onSubmitted={() => setProOpen(false)}
        />
      )}

      <SettingsDrawer
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        mode="snapshot"
        flowId={props.flowId}
        organizationId={props.orgId}
        canEdit={false}
        canPublish={false}
        hasCostBearing={props.hasCostBearing}
        flow={{ name: props.flowName, description: null, icon: null, gradient: null }}
        flowFailureContact={null}
        draftVersionId={props.draftVersionId}
        publishedVersionId={props.publishedVersionId}
        flowDataForEstimate={props.flowDataForEstimate}
        activeVersionId={props.activeVersionId}
      />
    </div>
  );
}
