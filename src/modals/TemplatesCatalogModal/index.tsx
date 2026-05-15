import { useState } from 'react';
import { useNavigate } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useAuthStore } from '@/auth/authStore';
import { useGetTemplate } from '@/api/templates/useGetTemplate';
import { client } from '@/api/client';
import type { Flow } from '@kineticflux/shared-dto/dist/runs/flow.entity';
import { useAlertStore } from '@/stores/alertStore';
import { useAssistantStore } from '@/stores/assistantStore';
import { flowsQueryKey } from '@/api/flows/useListFlows';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Sidebar } from './Sidebar';
import { GetStartedContent } from './GetStartedContent';
import { AllTemplatesContent } from './AllTemplatesContent';
import { SavedTemplatesContent } from './SavedTemplatesContent';
import { CategoryContent } from './CategoryContent';
import { ActionBar } from './ActionBar';
import { FlowDetailsStep, type FlowDetailsForm } from './FlowDetailsStep';

// ── Types ─────────────────────────────────────────────────────────────────────

export interface TemplatesCatalogModalProps {
  open: boolean;
  onClose: () => void;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

/** Derive orgId the same way FlowsCanvasPage does — first org-scoped permission entry. */
function useOrgId(): string {
  return useAuthStore(
    (s) => s.userPermissions.find((e) => e.organizationId !== null)?.organizationId ?? '',
  );
}

function extractTemplateId(selectedKey: string): string | undefined {
  if (selectedKey.startsWith('tpl:')) return selectedKey.slice(4);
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

  function renderContent() {
    const sharedProps = { selectedKey, onSelect: setSelectedKey };
    switch (activeNavKey) {
      case 'get-started':
        return <GetStartedContent {...sharedProps} />;
      case 'all':
        return <AllTemplatesContent {...sharedProps} />;
      case 'saved':
        return <SavedTemplatesContent {...sharedProps} />;
      default:
        return <CategoryContent categoryName={activeNavKey} {...sharedProps} />;
    }
  }

  function buildInitialDetails(): FlowDetailsForm {
    const detail = selectedTemplateDetail;
    if (selectedKey === 'blank' || !detail) {
      return { name: '', description: '', icon: 'Workflow', gradient: '0' };
    }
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

    const templateId = extractTemplateId(selectedKey);
    if (!templateId) return null;

    let detail = selectedTemplateDetail;
    if (!detail) {
      const detailRes = await client.get<typeof selectedTemplateDetail>(
        `/templates/${encodeURIComponent(templateId)}`,
      );
      detail = detailRes.data;
    }
    if (!detail) {
      pushAlert({ variant: 'error', title: t('templates.modal.errorLoadDetail', 'Failed to load template details') });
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

  async function handleCreate(form: FlowDetailsForm) {
    if (!selectedKey || !orgId) return;
    setSubmitting(true);
    try {
      const flow = await applySelection(form);
      if (!flow) return;
      qc.invalidateQueries({ queryKey: flowsQueryKey(orgId) });
      await navigate(`/flows/${flow.flowId}`);
      onClose();
    } catch {
      pushAlert({ variant: 'error', title: t('templates.modal.errorCreate', 'Failed to create flow') });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCreateWithAssist(form: FlowDetailsForm) {
    if (!selectedKey || !orgId) return;
    setSubmitting(true);
    try {
      const flow = await applySelection(form);
      if (!flow) return;
      qc.invalidateQueries({ queryKey: flowsQueryKey(orgId) });
      await navigate(`/flows/${flow.flowId}`);
      onClose();
      useAssistantStore.getState().setActiveFlow(flow.flowId);
      useAssistantStore.getState().open('fullscreen');
    } catch {
      pushAlert({ variant: 'error', title: t('templates.modal.errorCreate', 'Failed to create flow') });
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
        <button
          type="button"
          aria-label={t('templates.modal.closeDialog')}
          onClick={onClose}
          className="rounded-md p-1 text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <X size={18} aria-hidden="true" />
        </button>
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
    <Dialog open={open} onOpenChange={(isOpen) => { if (!isOpen) onClose(); }}>
      <DialogContent
        className="flex flex-col p-0 max-w-5xl h-[80vh] overflow-hidden [&>button]:hidden"
        aria-describedby={undefined}
      >
        {/* Visually hidden title satisfies Radix a11y requirement; visible title is in the header */}
        <DialogTitle className="sr-only">{t('templates.modal.catalogTitle')}</DialogTitle>
        <DialogDescription className="sr-only">
          {t('templates.modal.catalogDescription')}
        </DialogDescription>
        <TemplatesCatalogModalInner key="open" onClose={onClose} />
      </DialogContent>
    </Dialog>
  );
}
