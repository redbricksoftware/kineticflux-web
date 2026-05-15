import { useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import type { FlowGraph } from '@kineticflux/shared-dto/dist/runs/flow.entity';
import { InfoTab } from './tabs/InfoTab';
import { SettingsTab } from './tabs/SettingsTab';
import { HistoryTab } from './tabs/HistoryTab';
import { CostTab } from './tabs/CostTab';
import { TemplateTab } from './tabs/TemplateTab';

export interface SettingsDrawerProps {
  open: boolean;
  onClose: () => void;
  // Wiring props — each tab uses a subset
  flowId: string;
  organizationId: string;
  canEdit: boolean;
  canPublish: boolean;
  canSaveTemplate: boolean;
  hasCostBearing: boolean;
  flow: {
    name: string;
    description: string | null;
    icon: string | null;
    gradient: string | null;
  };
  flowFailureContact: string | null; // wired to SettingsTab in Task 3
  draftVersionId: string | null;
  publishedVersionId: string | null;
  flowDataForEstimate: FlowGraph;
  flowGraphForTemplate: { nodes?: unknown[]; edges?: unknown[] };
}

type TabKey = 'info' | 'settings' | 'history' | 'cost' | 'template';

export function SettingsDrawer(props: SettingsDrawerProps) {
  const { open, onClose, canSaveTemplate, hasCostBearing } = props;
  const [activeTab, setActiveTab] = useState<TabKey>('info');

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent
        className="max-w-[480px] sm:max-w-[480px] h-[80vh] sm:rounded-l-lg sm:rounded-r-none translate-x-0 right-0 left-auto top-[10vh] translate-y-0 p-0 gap-0 flex flex-col"
        aria-label="Flow settings"
      >
        <DialogHeader className="px-4 py-3 border-b border-border">
          <DialogTitle>Flow settings</DialogTitle>
        </DialogHeader>

        <Tabs
          value={activeTab}
          onValueChange={(v) => setActiveTab(v as TabKey)}
          className="flex flex-1 flex-col min-h-0"
        >
          <TabsList className="px-4">
            <TabsTrigger value="info">Info</TabsTrigger>
            <TabsTrigger value="settings">Settings</TabsTrigger>
            <TabsTrigger value="history">History</TabsTrigger>
            <TabsTrigger
              value="cost"
              aria-disabled={!hasCostBearing}
              title={hasCostBearing ? undefined : 'No cost-bearing components in this flow'}
            >
              Cost
            </TabsTrigger>
            {canSaveTemplate && <TabsTrigger value="template">Template</TabsTrigger>}
          </TabsList>

          <div className="flex-1 overflow-y-auto px-4 pb-4">
            <TabsContent value="info">
              <InfoTab
                organizationId={props.organizationId}
                flowId={props.flowId}
                initialName={props.flow.name}
                initialDescription={props.flow.description}
                initialIcon={props.flow.icon}
                initialGradient={props.flow.gradient}
              />
            </TabsContent>
            <TabsContent value="settings">
              <SettingsTab
                organizationId={props.organizationId}
                flowId={props.flowId}
                flowFailureContact={props.flowFailureContact}
              />
            </TabsContent>
            <TabsContent value="history">
              <HistoryTab
                orgId={props.organizationId}
                flowId={props.flowId}
                publishedVersionId={props.publishedVersionId}
                draftVersionId={props.draftVersionId}
                canPublish={props.canPublish}
              />
            </TabsContent>
            <TabsContent value="cost">
              {props.hasCostBearing ? (
                <CostTab
                  orgId={props.organizationId}
                  flowId={props.flowId}
                  flowData={props.flowDataForEstimate}
                />
              ) : (
                <p className="text-sm text-muted-foreground">
                  No cost-bearing components in this flow.
                </p>
              )}
            </TabsContent>
            {canSaveTemplate && (
              <TabsContent value="template">
                <TemplateTab
                  flow={{
                    flowId: props.flowId,
                    description: props.flow.description ?? undefined,
                    organizationId: props.organizationId,
                    data: props.flowGraphForTemplate,
                  }}
                />
              </TabsContent>
            )}
          </div>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}
