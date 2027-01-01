import { EditsOf, LoadFailed } from '@/components/ui';
import { useMemo, useState } from 'react';
import { useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import {
  ReactFlow,
  ReactFlowProvider,
  Background,
  Controls,
  MiniMap,
  useNodesState,
  useEdgesState,
  addEdge,
  ConnectionLineType,
  type Connection,
  type Edge,
  type EdgeChangeset,
  type Node,
  type NodeChangeset,
} from '@xyflow/react';

import { PermissionENUM, TemplateScopeENUM } from '@kineticflux/shared-dto/enums/index';

import { useAuthStore } from '@/auth/authStore';
import { useCanvasColorMode } from '@/canvas/useCanvasColorMode';
import { useListOrgs } from '@/api/organizations/useListOrgs';
import { useManifests } from '@/hooks/useComponentManifests';
import { CanvasRunControlsProvider } from '@/pages/FlowsCanvasPage/nodes/CanvasRunControlsContext';
import { IncomingByInputProvider } from '@/pages/FlowsCanvasPage/nodes/IncomingByInputContext';
import { TranslatedManifestsProvider } from '@/pages/FlowsCanvasPage/nodes/TranslatedManifestsContext';
import { useTemplateDetailQuery, type EditedTemplate } from './api/useTemplateDetailQuery';
import { TemplateEditorToolbar } from './TemplateEditorToolbar';
import { SaveTemplateModal } from './SaveTemplateModal';
import { TestRunPanel } from './TestRunPanel';
import { useAlertStore } from '@/stores/alertStore';
import { canBeSaved, stepsAreSaved } from '@/canvas/stepsAreSaved';
import { useUnloadGuard } from './hooks/useUnloadGuard';
import { nodeTypes, defaultEdgeOptions } from './canvasConfig';
import { withoutRunStyle } from '@/pages/FlowsCanvasPage/runs/runStyledEdges';

interface TemplateMetadata {
  name: string;
  description: string | null;
  icon: string | null;
  gradient: string | null;
  aiSummary: string | null;
  aiUsageNotes: string | null;
  categoryIds: string[];
}

const EMPTY_METADATA: TemplateMetadata = {
  name: '',
  description: null,
  icon: null,
  gradient: null,
  aiSummary: null,
  aiUsageNotes: null,
  categoryIds: [],
};

function TemplateEditorInner({ templateId }: { templateId: string }) {
  const { t } = useTranslation(['admin', 'canvas']);
  const push = useAlertStore((s) => s.push);
  const query = useTemplateDetailQuery(templateId);
  const { data: template, isPending } = query;

  const userPermissions = useAuthStore((s) => s.userPermissions);

  const [nodes, setNodes, onNodesChangeRaw] = useNodesState<Node>([]);
  const [edges, setEdges, onEdgesChangeRaw] = useEdgesState<Edge>([]);
  const [meta, setMeta] = useState<TemplateMetadata>(EMPTY_METADATA);
  const [lockVersion, setLockVersion] = useState<number | null>(null);
  const [saveOpen, setSaveOpen] = useState(false);
  const [testRunOpen, setTestRunOpen] = useState(false);
  const [dirty, setDirty] = useState(false);

  const show = (shown: EditedTemplate) => {
    setNodes((shown.nodes ?? []) as Node[]);
    setEdges(withoutRunStyle((shown.edges ?? []) as Edge[]));
    setMeta({
      name: shown.name,
      description: shown.description,
      icon: shown.icon,
      gradient: shown.gradient,
      aiSummary: shown.aiSummary ?? null,
      aiUsageNotes: shown.aiUsageNotes ?? null,
      categoryIds: (shown.categories ?? []).map((c) => c.categoryId),
    });
    setLockVersion(shown.lockVersion);
    setDirty(false);
  };

  // Any refetch can bring a newer version. Over unsaved edits it is not shown: they keep the
  // version that they are based on, so that svc refuses to save them over it (web-034-03).
  if (template && (lockVersion === null || (!dirty && template.lockVersion > lockVersion))) show(template);

  useUnloadGuard(dirty);
  const canvasColorMode = useCanvasColorMode();

  // Mirror FlowsCanvasPage: ignore xyflow's selection/dimension churn so that
  // simply clicking a node doesn't mark the template dirty.
  const onNodesChange = (changes: NodeChangeset<Node>) => {
    onNodesChangeRaw(changes);
    if (changes.toArray().some((c) => c.type !== 'select' && c.type !== 'dimensions')) {
      setDirty(true);
    }
  };
  const onEdgesChange = (changes: EdgeChangeset<Edge>) => {
    onEdgesChangeRaw(changes);
    if (changes.toArray().some((c) => c.type !== 'select')) {
      setDirty(true);
    }
  };

  // Derive orgs where the user has FLOW_EXECUTE — used by TestRunPanel.
  // Names come from /organizations (JWT only carries IDs); fall back to the
  // ID until the list resolves so the picker still renders something.
  const orgsList = useListOrgs({ pageSize: 100 });
  const orgNameById = new Map((orgsList.data?.items ?? []).map((o) => [o.organizationId, o.name]));
  const runFlowOrgs = userPermissions
    .filter(
      (e) =>
        e.organizationId !== null &&
        e.permissions.includes(PermissionENUM.FLOW_EXECUTE),
    )
    .map((e) => ({
      orgId: e.organizationId as string,
      orgName: orgNameById.get(e.organizationId as string) ?? (e.organizationId as string),
    }));

  const onConnect = (params: Connection) => {
    setEdges((eds) => addEdge(params, eds));
    setDirty(true);
  };

  // Without an organization: the administrator may belong to none, and the template to
  // none that they can read. An empty map would hide the fields and miss the secrets.
  const manifestsById = useManifests(null);

  // What a step does on the canvas of a flow, without a run: it is no flow.
  const stepControls = useMemo(() => {
    const writeNodeInput = (nodeId: string, inputName: string, value: unknown) => {
      setNodes((nds) => nds.map((n) => (n.id === nodeId ? { ...n, data: { ...n.data, [inputName]: value } } : n)));
    };
    return {
      flowId: null,
      activeFlowRunId: null,
      canExecute: false,
      dirty: false,
      ensureSaved: () => Promise.resolve(false),
      onRunStarted: () => {},
      onNodeInputChange: (nodeId: string, inputName: string, value: unknown) => {
        writeNodeInput(nodeId, inputName, value);
        setDirty(true);
      },
      onNodeInputNormalize: writeNodeInput,
    };
  }, [setNodes]);

  if (query.isError && !template) return <div className="p-6"><LoadFailed query={query} title={t('templates.failedToLoad')} /></div>;
  if (isPending || !template || lockVersion === null) {
    return (
      <div className="flex h-screen items-center justify-center text-sm text-muted-fg">
        {t('templateEditor.loading')}
      </div>
    );
  }

  const orgName =
    template.scope === TemplateScopeENUM.ORG
      ? (template.organizationId ?? '—')
      : null;

  return (
    <EditsOf query={query}><div className="flex h-screen flex-col">
      <TemplateEditorToolbar
        templateName={template.name}
        scope={template.scope}
        orgName={orgName}
        dirty={dirty}
        saving={false}
        testRunInFlight={testRunOpen}
        canTestRun={runFlowOrgs.length > 0 && nodes.length > 0}
        onSaveClick={() => {
          if (canBeSaved()) setSaveOpen(true);
          else push({ variant: 'error', title: t('canvas:canvas.unreadableField') });
        }}
        onTestRunClick={() => setTestRunOpen(true)}
      />
      <div className="flex flex-1 overflow-hidden">
        <div className="flex-1">
          <TranslatedManifestsProvider orgId={null}>
            <IncomingByInputProvider nodes={nodes} edges={edges} manifests={manifestsById}>
              <CanvasRunControlsProvider value={stepControls}>
                <ReactFlow
                  forceColorMode={canvasColorMode}
                  nodeTypes={nodeTypes}
                  nodes={nodes}
                  edges={edges}
                  defaultEdgeOptions={defaultEdgeOptions}
                  connectionLineType={ConnectionLineType.Bezier}
                  onNodesChange={onNodesChange}
                  onEdgesChange={onEdgesChange}
                  onConnect={onConnect}
                  fitView
                >
                  <Background color="var(--color-border)" />
                  <Controls />
                  <MiniMap nodeColor="var(--color-muted)" maskColor="var(--color-bg)" />
                </ReactFlow>
              </CanvasRunControlsProvider>
            </IncomingByInputProvider>
          </TranslatedManifestsProvider>
        </div>
        {testRunOpen && (
          <TestRunPanel
            templateId={template.templateId}
            graph={{ nodes: nodes as Parameters<typeof TestRunPanel>[0]['graph']['nodes'], edges }}
            runFlowOrgs={runFlowOrgs}
            onClose={() => setTestRunOpen(false)}
          />
        )}
      </div>
      <SaveTemplateModal
        open={saveOpen}
        onClose={() => setSaveOpen(false)}
        templateId={template.templateId}
        currentMetadata={meta}
        currentGraph={{ nodes: nodes as Parameters<typeof SaveTemplateModal>[0]['currentGraph']['nodes'], edges }}
        lockVersion={lockVersion}
        onSaved={(saved) => {
          show(saved);
          stepsAreSaved();
        }}
      />
    </div></EditsOf>
  );
}

export default function TemplateEditorPage() {
  const { templateId } = useParams<{ templateId: string }>();

  if (!templateId) return null;

  return (
    <ReactFlowProvider>
      <TemplateEditorInner key={templateId} templateId={templateId} />
    </ReactFlowProvider>
  );
}
