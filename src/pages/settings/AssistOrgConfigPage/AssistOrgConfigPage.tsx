import { useState } from 'react';
import { useParams } from 'react-router';
import { AssistModeENUM } from '@kineticflux/shared-dto/dist/shared/enums/assistMode.enum';
import { PermissionENUM } from '@kineticflux/shared-dto/dist/shared/enums';
import { useOrgAssistConfig, useUpdateOrgAssistConfig } from '@/api/assistConfig';
import { useAuthStore } from '@/auth/authStore';
import { ModeRadioCards } from './ModeRadioCards';
import { ModeChangeConfirmModal } from './ModeChangeConfirmModal';
import { OrgKeyForm } from './OrgKeyForm';

export function AssistOrgConfigPage() {
  const { orgId = '' } = useParams<{ orgId: string }>();
  const cfg = useOrgAssistConfig(orgId);
  const update = useUpdateOrgAssistConfig(orgId);
  const isPlatformAdmin = useAuthStore((s) =>
    s.hasPermission(null, PermissionENUM.ASSIST_PLATFORM_CONFIGURE),
  );
  const [pendingMode, setPendingMode] = useState<AssistModeENUM | null>(null);

  if (cfg.isLoading || !cfg.data) return <div>Loading...</div>;

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-xl font-semibold">Assist</h1>
        <p className="text-sm text-zinc-500 mt-1">
          Choose how Assist runs for this organization.
        </p>
      </div>
      <ModeRadioCards
        current={cfg.data.mode}
        selected={cfg.data.mode}
        onSelect={(m) => {
          if (m !== cfg.data!.mode) setPendingMode(m);
        }}
        isPlatformAdmin={isPlatformAdmin}
      />
      {pendingMode && (
        <ModeChangeConfirmModal
          from={cfg.data.mode}
          to={pendingMode}
          onCancel={() => setPendingMode(null)}
          onConfirm={async () => {
            await update.mutateAsync({ mode: pendingMode });
            setPendingMode(null);
          }}
        />
      )}
      {cfg.data.mode === AssistModeENUM.ORG_KEY && (
        <section className="border-t pt-6">
          <h2 className="text-base font-medium mb-4">Organization API Key</h2>
          <OrgKeyForm
            initial={cfg.data}
            onSubmit={async (body) => { await update.mutateAsync({ ...body }); }}
          />
        </section>
      )}
    </div>
  );
}
