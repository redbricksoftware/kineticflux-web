import { useEffect, useMemo, useState } from 'react';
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
import { useTemplateDetailQuery } from './api/useTemplateDetailQuery';
import { TemplateEditorToolbar } from './TemplateEditorToolbar';
import { SaveTemplateModal } from './SaveTemplateModal';
import { TestRunPanel } from './TestRunPanel';
import { useUnloadGuard } from './hooks/useUnloadGuard';
import { nodeTypes, defaultEdgeOptions } from './canvasConfig';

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
  const { t } = useTranslation('admin');
  const { data: template, isPending, refetch } = useTemplateDetailQuery(templateId);

  const userPermissions = useAuthStore((s) => s.userPermissions);

  const [nodes, setNodes, onNodesChangeRaw] = useNodesState<Node>([]);
  const [edges, setEdges, onEdgesChangeRaw] = useEdgesState<Edge>([]);
  const [meta, setMeta] = useState<TemplateMetadata>(EMPTY_METADATA);
  const [lockVersion, setLockVersion] = useState(1);
  const [saveOpen, setSaveOpen] = useState(false);
  const [testRunOpen, setTestRunOpen] = useState(false);
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    if (!template) return;
    setNodes((template.nodes ?? []) as Node[]);
    setEdges((template.edges ?? []) as Edge[]);
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setMeta({
      name: template.name,
      description: template.description,
      icon: template.icon,
      gradient: template.gradient,
      aiSummary: template.aiSummary ?? null,
      aiUsageNotes: template.aiUsageNotes ?? null,
      categoryIds: (template.categories ?? []).map((c) => c.categoryId),
    });
    setLockVersion(template.lockVersion);
    setDirty(false);
    // setNodes/setEdges are xyflow's stable useNodesState/useEdgesState setters
    // (referentially stable across renders); listing them satisfies the rule
    // without scheduling extra re-runs — this effect still only re-hydrates when
    // `template` changes.
  }, [template, setNodes, setEdges]);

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

  // index-1-1: the SaveTemplateModal secret-field scan is manifest-driven, and
  // useActiveOrgId() resolves to null on /admin/templates (cross-org admin route)
  // — an empty manifest map would disable the SECRET_LOCKED gate. Key manifests
  // off the TEMPLATE's own org (mirrors SaveAsTemplateModal keying off the flow's
  // org). PLATFORM-scoped templates carry a null org, so fall back to any concrete
  // org the admin belongs to; the component catalog is global/org-agnostic, so
  // any org the caller can read returns the identical manifest set.
  const manifestOrgId =
    template?.organizationId ??
    userPermissions.find((e) => e.organizationId !== null)?.organizationId ??
    undefined;

  const manifestsById = useManifests(manifestOrgId);

  // What a step does on the canvas of a flow, without a run: it is no flow.
  const stepControls = useMemo(
    () => ({
      flowId: null,
      activeFlowRunId: null,
      canExecute: false,
      dirty: false,
      ensureSaved: () => Promise.resolve(false),
      onRunStarted: () => {},
      onNodeInputChange: (nodeId: string, inputName: string, value: unknown) => {
        setNodes((nds) => nds.map((n) => (n.id === nodeId ? { ...n, data: { ...n.data, [inputName]: value } } : n)));
        setDirty(true);
      },
    }),
    [setNodes],
  );

  if (isPending || !template) {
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
    <div className="flex h-screen flex-col">
      <TemplateEditorToolbar
        templateName={template.name}
        scope={template.scope}
        orgName={orgName}
        dirty={dirty}
        saving={false}
        testRunInFlight={testRunOpen}
        canTestRun={runFlowOrgs.length > 0 && nodes.length > 0}
        onSaveClick={() => setSaveOpen(true)}
        onTestRunClick={() => setTestRunOpen(true)}
      />
      <div className="flex flex-1 overflow-hidden">
        <div className="flex-1">
          <TranslatedManifestsProvider orgId={manifestOrgId}>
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
        manifestOrgId={manifestOrgId}
        lockVersion={lockVersion}
        onSaved={(newLockVersion) => {
          setLockVersion(newLockVersion);
          setDirty(false);
          void refetch();
        }}
      />
    </div>
  );
}

export default function TemplateEditorPage() {
  const { templateId } = useParams<{ templateId: string }>();

  if (!templateId) return null;

  return (
    <ReactFlowProvider>
      <TemplateEditorInner templateId={templateId} />
    </ReactFlowProvider>
  );
}
