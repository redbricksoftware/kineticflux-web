import { useState } from 'react';
import { useNavigate } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useActiveOrgId } from '@/auth/useActiveOrgId';
import { useGetTemplate } from '@/api/templates/useGetTemplate';
import { useCommunityTemplateDetail } from '@/api/communityTemplates/useCommunityTemplateDetail';
import { client } from '@/api/client';
import type { Flow } from '@kineticflux/shared-dto/runs/flow.entity';
import type { CommunityTemplateDetailDTO } from '@kineticflux/shared-dto/templates/communityTemplate.dto';
import { useAlertStore } from '@/stores/alertStore';
import { useAssistantStore } from '@/stores/assistantStore';
import { flowsQueryKey } from '@/api/flows/useListFlows';
import { Dialog, DialogTitle, DialogDescription, IconButton } from '@/components/ui';
import { Sidebar } from './Sidebar';
import { GetStartedContent } from './GetStartedContent';
import { AllTemplatesContent } from './AllTemplatesContent';
import { SavedTemplatesContent } from './SavedTemplatesContent';
import { CategoryContent } from './CategoryContent';
import { CommunityContent } from './CommunityContent';
import { ActionBar } from './ActionBar';
import { FlowDetailsStep, type FlowDetailsForm } from './FlowDetailsStep';

// ── Types ─────────────────────────────────────────────────────────────────────

export interface TemplatesCatalogModalProps {
  open: boolean;
  onClose: () => void;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

/** Derive orgId the same way FlowsCanvasPage does — impersonation-aware via useActiveOrgId. */
function useOrgId(): string {
  return useActiveOrgId() ?? '';
}

function extractTemplateId(selectedKey: string): string | undefined {
  if (selectedKey.startsWith('tpl:')) return selectedKey.slice(4);
  return undefined;
}

function extractCommunityTemplateId(selectedKey: string): string | undefined {
  if (selectedKey.startsWith('ctpl:')) return selectedKey.slice(5);
  return undefined;
}

// ── Inner component (unmounts + remounts on open) ─────────────────────────────

function TemplatesCatalogModalInner({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation('flows');
  const navigate = useNavigate();
  const orgId = useOrgId();
  const qc = useQueryClient();
  const pushAlert = useAlertStore((s) => s.push);

  const [activeNavKey, setActiveNavKey] = useState<string>('get-started');
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [step, setStep] = useState<1 | 2>(1);
  const [submitting, setSubmitting] = useState(false);

  const selectedTemplateId = selectedKey ? extractTemplateId(selectedKey) : undefined;
  const { data: selectedTemplateDetail } = useGetTemplate(selectedTemplateId);

  // Community-templates Task 12: community selections carry a `ctpl:` prefix
  // and resolve through the CONSENT-GATED community detail route (never the
  // legacy `/templates/:id`, which svc excludes COMMUNITY-scope rows from).
  // Proactively warming this hook (mirroring useGetTemplate above) lets Step 2
  // prefill name/description/icon/gradient the same way legacy templates do;
  // applySelection below still carries its own client.get fallback for the
  // edge case where Create is clicked before this query has resolved.
  const selectedCommunityTemplateId = selectedKey ? extractCommunityTemplateId(selectedKey) : undefined;
  const { data: selectedCommunityDetail } = useCommunityTemplateDetail(
    orgId,
    selectedCommunityTemplateId ?? null,
  );

  function renderContent() {
    const sharedProps = { selectedKey, onSelect: setSelectedKey };
    switch (activeNavKey) {
      case 'get-started':
        return <GetStartedContent {...sharedProps} />;
      case 'all':
        return <AllTemplatesContent {...sharedProps} />;
      case 'saved':
        return <SavedTemplatesContent {...sharedProps} />;
      case 'community':
        return (
          <CommunityContent
            {...sharedProps}
            onExitCommunity={() => setActiveNavKey('all')}
          />
        );
      default:
        return <CategoryContent categoryName={activeNavKey} {...sharedProps} />;
    }
  }

  function buildInitialDetails(): FlowDetailsForm {
    const defaults: FlowDetailsForm = { name: '', description: '', icon: 'Workflow', gradient: '0' };
    if (selectedKey === 'blank') return defaults;

    if (selectedCommunityTemplateId) {
      const detail = selectedCommunityDetail;
      if (!detail) return defaults;
      return {
        name: detail.name,
        description: detail.description ?? '',
        icon: detail.icon ?? 'Workflow',
        gradient: detail.gradient ?? '0',
      };
    }

    const detail = selectedTemplateDetail;
    if (!detail) return defaults;
    return {
      name: detail.name,
      description: detail.description ?? '',
      icon: detail.icon ?? 'Workflow',
      gradient: detail.gradient ?? '0',
    };
  }

  async function applySelection(form: FlowDetailsForm): Promise<Flow | null> {
    if (!selectedKey || !orgId) return null;

    if (selectedKey === 'blank') {
      const res = await client.post<Flow>(`/organizations/${orgId}/flows`, {
        name: form.name,
        description: form.description || undefined,
        icon: form.icon,
        gradient: form.gradient,
        data: { nodes: [], edges: [], viewport: { x: 0, y: 0, zoom: 1 } },
        basedOnTemplateId: null,
      });
      return res.data;
    }

    if (selectedCommunityTemplateId) {
      let detail = selectedCommunityDetail;
      if (!detail) {
        // Fallback for the case Create is clicked before the proactive
        // useCommunityTemplateDetail query above has resolved — same
        // CONSENT-GATED community detail route, never `/templates/:id`.
        const detailRes = await client.get<CommunityTemplateDetailDTO>(
          `/organizations/${orgId}/templates/community/${encodeURIComponent(selectedCommunityTemplateId)}`,
        );
        detail = detailRes.data;
      }
      if (!detail) {
        pushAlert({ variant: 'error', title: t('templates.modal.errorLoadDetail') });
        return null;
      }

      const res = await client.post<Flow>(`/organizations/${orgId}/flows`, {
        name: form.name,
        description: form.description || undefined,
        icon: form.icon,
        gradient: form.gradient,
        data: {
          nodes: detail.nodes,
          edges: detail.edges,
          viewport: { x: 0, y: 0, zoom: 1 },
        },
        basedOnTemplateId: selectedCommunityTemplateId,
      });
      return res.data;
    }

    const templateId = extractTemplateId(selectedKey);
    if (!templateId) {
      // web-18-F3: malformed selectedKey — surface an error instead of silently
      // returning null and leaving the user with a frozen-looking UI.
      pushAlert({ variant: 'error', title: t('templates.modal.errorInvalidSelection') });
      return null;
    }

    let detail = selectedTemplateDetail;
    if (!detail) {
      const detailRes = await client.get<typeof selectedTemplateDetail>(
        `/templates/${encodeURIComponent(templateId)}`,
      );
      detail = detailRes.data;
    }
    if (!detail) {
      pushAlert({ variant: 'error', title: t('templates.modal.errorLoadDetail') });
      return null;
    }

    const res = await client.post<Flow>(`/organizations/${orgId}/flows`, {
      name: form.name,
      description: form.description || undefined,
      icon: form.icon,
      gradient: form.gradient,
      data: {
        nodes: detail.nodes,
        edges: detail.edges,
        viewport: { x: 0, y: 0, zoom: 1 },
      },
      basedOnTemplateId: templateId,
    });
    return res.data;
  }

  // Sticky (ttl: null) disclaimer shown after a COMMUNITY template install —
  // spec §5 banner intent / plan decision 9. Community templates are not
  // vetted by Kinetic Flux, so this stays up until the user dismisses it
  // manually rather than auto-expiring like a normal toast.
  function maybePushCommunityInstallNotice(key: string) {
    if (!extractCommunityTemplateId(key)) return;
    useAlertStore.getState().push({
      variant: 'info',
      title: t('templates.community.postInstallTitle'),
      description: t('templates.community.postInstallBody'),
      ttl: null,
    });
  }

  async function handleCreate(form: FlowDetailsForm) {
    if (!selectedKey) return;
    if (!orgId) {
      pushAlert({ variant: 'error', title: t('templates.modal.noOrgError') });
      return;
    }
    const key = selectedKey;
    setSubmitting(true);
    try {
      const flow = await applySelection(form);
      if (!flow) return;
      qc.invalidateQueries({ queryKey: flowsQueryKey(orgId) });
      maybePushCommunityInstallNotice(key);
      await navigate(`/flows/${flow.flowId}`);
      onClose();
    } catch {
      pushAlert({ variant: 'error', title: t('templates.modal.errorCreate') });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCreateWithAssist(form: FlowDetailsForm) {
    if (!selectedKey) return;
    if (!orgId) {
      pushAlert({ variant: 'error', title: t('templates.modal.noOrgError') });
      return;
    }
    const key = selectedKey;
    setSubmitting(true);
    try {
      const flow = await applySelection(form);
      if (!flow) return;
      qc.invalidateQueries({ queryKey: flowsQueryKey(orgId) });
      maybePushCommunityInstallNotice(key);
      await navigate(`/flows/${flow.flowId}`);
      onClose();
      useAssistantStore.getState().setActiveFlow(flow.flowId);
      useAssistantStore.getState().open('fullscreen');
    } catch {
      pushAlert({ variant: 'error', title: t('templates.modal.errorCreate') });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between border-b border-border px-4 py-3">
        <h1 className="text-base font-semibold text-foreground">
          {step === 1 ? t('templates.modal.title') : t('templates.modal.flowDetails')}
        </h1>
        <IconButton
          type="button"
          aria-label={t('templates.modal.closeDialog')}
          onClick={onClose}
        >
          <X size={18} data-slot="icon" aria-hidden="true" />
        </IconButton>
      </div>

      {step === 1 ? (
        <>
          <div className="flex flex-1 overflow-hidden">
            <Sidebar activeKey={activeNavKey} onSelect={setActiveNavKey} />
            <div className="flex-1 overflow-y-auto p-5">{renderContent()}</div>
          </div>
          <ActionBar
            selectedKey={selectedKey}
            submitting={submitting}
            onCancel={onClose}
            onContinue={() => setStep(2)}
          />
        </>
      ) : (
        <FlowDetailsStep
          initial={buildInitialDetails()}
          submitting={submitting}
          onBack={() => setStep(1)}
          onCreate={(form) => void handleCreate(form)}
          onCreateWithAssist={(form) => void handleCreateWithAssist(form)}
        />
      )}
    </div>
  );
}

// ── Public component ──────────────────────────────────────────────────────────

export function TemplatesCatalogModal({ open, onClose }: TemplatesCatalogModalProps) {
  const { t } = useTranslation('flows');
  if (!open) return null;
  return (
    <Dialog open={open} onClose={onClose} size="5xl">
      {/* Visually hidden title satisfies Radix a11y requirement; visible title is in the header */}
      <DialogTitle className="sr-only">{t('templates.modal.catalogTitle')}</DialogTitle>
      <DialogDescription className="sr-only">
        {t('templates.modal.catalogDescription')}
      </DialogDescription>
      <div className="flex flex-col p-0 h-[80vh] overflow-hidden">
        <TemplatesCatalogModalInner key="open" onClose={onClose} />
      </div>
    </Dialog>
  );
}
