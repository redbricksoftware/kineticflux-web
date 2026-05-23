import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router';
import { ReactFlow, Background, Controls } from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { useDependencyAtlas } from '@/api/dependency-graph/useDependencyAtlas';

export function DependencyGraphPage() {
  const { t } = useTranslation('admin');
  const { orgId = '' } = useParams<{ orgId: string }>();
  const { data, isLoading, error } = useDependencyAtlas(orgId);

  // Suppress TS unused-variable warnings until K3/K6 consume these.
  void data;
  void isLoading;

  if (error) {
    return (
      <div className="p-4 text-red-600">{t('dependencyGraph.errors.loadFailed')}</div>
    );
  }

  return (
    <div className="flex h-full flex-col">
      <header className="p-4">
        <h1 className="text-xl font-semibold">{t('dependencyGraph.title')}</h1>
        <p className="text-sm text-gray-500">{t('dependencyGraph.subtitle')}</p>
      </header>
      <div className="flex-1" data-testid="atlas-canvas">
        <ReactFlow
          nodes={[]}
          edges={[]}
          nodesDraggable={false}
          nodesConnectable={false}
          fitView
        >
          <Background />
          <Controls showInteractive={false} />
        </ReactFlow>
      </div>
    </div>
  );
}
