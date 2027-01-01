import { useState } from 'react';
import { useNavigate } from 'react-router';
import { X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useActiveOrgId } from '@/auth/useActiveOrgId';
import { useGetTemplate } from '@/api/templates/useGetTemplate';
import { useCommunityTemplateDetail } from '@/api/communityTemplates/useCommunityTemplateDetail';
import type { CreateFlowDTO, FlowGraph } from '@kineticflux/shared-dto/runs/flow.entity';
import { useAlertStore } from '@/stores/alertStore';
import { useAssistantStore } from '@/stores/assistantStore';
import { useCreateFlow } from '@/api/flows/useCreateFlow';
import { Dialog, DialogTitle, DialogDescription, IconButton, Banner, LoadingState, SecondaryButton } from '@/components/ui';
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
  const createFlow = useCreateFlow(orgId);
  const pushAlert = useAlertStore((s) => s.push);

  const [activeNavKey, setActiveNavKey] = useState<string>('get-started');
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [step, setStep] = useState<1 | 2>(1);
  const [submitting, setSubmitting] = useState(false);

  const selectedTemplateId = selectedKey ? extractTemplateId(selectedKey) : undefined;
  const templateDetail = useGetTemplate(selectedTemplateId);

  // Community-templates Task 12: community selections carry a `ctpl:` prefix
  // and resolve through the CONSENT-GATED community detail route (never the
  // legacy `/templates/:id`, which svc excludes COMMUNITY-scope rows from).
  const selectedCommunityTemplateId = selectedKey ? extractCommunityTemplateId(selectedKey) : undefined;
  const communityDetail = useCommunityTemplateDetail(
    orgId,
    selectedCommunityTemplateId ?? null,
  );

  // Null for the blank flow. Step 2 waits for it: its form takes over what it starts with (web-030-02).
  const detail = selectedCommunityTemplateId ? communityDetail : selectedTemplateId ? templateDetail : null;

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
    if (!detail?.data) return defaults;
    return {
      name: detail.data.name,
      description: detail.data.description ?? '',
      icon: detail.data.icon ?? 'Workflow',
      gradient: detail.data.gradient ?? '0',
    };
  }

  /** The flow to create from what is selected. Null, and an alert, if that is not possible. */
  function flowToCreate(form: FlowDetailsForm): CreateFlowDTO | null {
    if (!selectedKey) return null;
    const flow = (graph: Pick<FlowGraph, 'nodes' | 'edges'>, basedOnTemplateId?: string): CreateFlowDTO => ({
      name: form.name,
      description: form.description || undefined,
      icon: form.icon,
      gradient: form.gradient,
      data: { nodes: graph.nodes, edges: graph.edges, viewport: { x: 0, y: 0, zoom: 1 } },
      basedOnTemplateId,
    });

    if (selectedKey === 'blank') return flow({ nodes: [], edges: [] });

    const templateId = selectedCommunityTemplateId ?? extractTemplateId(selectedKey);
    if (!templateId) {
      // web-18-F3: malformed selectedKey — surface an error instead of silently
      // returning null and leaving the user with a frozen-looking UI.
      pushAlert({ variant: 'error', title: t('templates.modal.errorInvalidSelection') });
      return null;
    }

    // Step 2 is only shown once it is there.
    if (!detail?.data) return null;
    return flow(detail.data, templateId);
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

  async function handleCreate(form: FlowDetailsForm, withAssist: boolean) {
    if (!selectedKey) return;
    if (!orgId) {
      pushAlert({ variant: 'error', title: t('templates.modal.noOrgError') });
      return;
    }
    const key = selectedKey;
    setSubmitting(true);
    try {
      const dto = flowToCreate(form);
      if (!dto) return;
      const flow = await createFlow.mutateAsync(dto);
      maybePushCommunityInstallNotice(key);
      // svc takes a flow live only if it could be published as it is (D116).
      if (key !== 'blank' && flow.publishedVersionId === null) {
        pushAlert({ variant: 'info', title: t('templates.modal.isDraft'), description: t('templates.modal.isDraftHint'), ttl: null });
      }
      await navigate(`/flows/${flow.flowId}`);
      onClose();
      if (withAssist) {
        useAssistantStore.getState().setActiveFlow(flow.flowId);
        useAssistantStore.getState().open('fullscreen');
      }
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
          <div className="flex flex-1 flex-col overflow-hidden sm:flex-row">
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
      ) : detail && !detail.data ? (
        <div className="space-y-4 p-5">
          {detail.isError ? (
            <Banner intent="danger" role="alert">{t('templates.modal.errorLoadDetail')}</Banner>
          ) : (
            <LoadingState label={t('templates.modal.loadingTemplates')} />
          )}
          <div className="flex gap-2">
            <SecondaryButton type="button" onClick={() => setStep(1)}>{t('templates.modal.flowDetails.back')}</SecondaryButton>
            {detail.isError && (
              <SecondaryButton type="button" onClick={() => void detail.refetch()}>{t('templates.modal.retry')}</SecondaryButton>
            )}
          </div>
        </div>
      ) : (
        <FlowDetailsStep
          initial={buildInitialDetails()}
          submitting={submitting}
          onBack={() => setStep(1)}
          onCreate={(form) => void handleCreate(form, false)}
          onCreateWithAssist={(form) => void handleCreate(form, true)}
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
