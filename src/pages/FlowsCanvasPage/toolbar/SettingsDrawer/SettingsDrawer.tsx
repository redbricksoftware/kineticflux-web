import { useState } from 'react';
import { useTranslation } from 'react-i18next';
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
import { RunHistoryTab } from './tabs/RunHistoryTab';

export interface SettingsDrawerProps {
  open: boolean;
  onClose: () => void;
  // Wiring props — each tab uses a subset
  flowId: string;
  organizationId: string;
  canEdit: boolean;
  canPublish: boolean;
  hasCostBearing: boolean;
  flow: {
    name: string;
    description: string | null;
    icon: string | null;
    gradient: string | null;
  };
  flowFailureContact: string | null;
  draftVersionId: string | null;
  publishedVersionId: string | null;
  flowDataForEstimate: FlowGraph;
  mode?: 'edit' | 'snapshot';
  activeVersionId?: string;
  dirty?: boolean;
  onSave?: () => Promise<void>;
  onDiscard?: () => void;
}

type TabKey = 'info' | 'settings' | 'history' | 'cost' | 'runs';

export function SettingsDrawer(props: SettingsDrawerProps) {
  const { t } = useTranslation('canvas');
  const { open, onClose, hasCostBearing } = props;
  const mode = props.mode ?? 'edit';
  const isSnapshot = mode === 'snapshot';
  const [activeTab, setActiveTab] = useState<TabKey>(isSnapshot ? 'history' : 'info');

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent
        className="max-w-[480px] sm:max-w-[480px] h-[80vh] sm:rounded-l-lg sm:rounded-r-none translate-x-0 right-0 left-auto top-[10vh] translate-y-0 p-0 gap-0 flex flex-col"
        aria-label={t('settings.ariaLabel')}
      >
        <DialogHeader className="px-4 py-3 border-b border-border">
          <DialogTitle>{t('settings.title')}</DialogTitle>
        </DialogHeader>

        <Tabs
          value={activeTab}
          onValueChange={(v) => setActiveTab(v as TabKey)}
          className="flex flex-1 flex-col min-h-0"
        >
          <TabsList className="px-4">
            {!isSnapshot && <TabsTrigger value="info">{t('settings.tab.info')}</TabsTrigger>}
            {!isSnapshot && <TabsTrigger value="settings">{t('settings.tab.settings')}</TabsTrigger>}
            <TabsTrigger value="history">{t('settings.tab.history')}</TabsTrigger>
            <TabsTrigger
              value="cost"
              aria-disabled={!hasCostBearing}
              title={hasCostBearing ? undefined : t('settings.tab.cost.disabled')}
            >
              {t('settings.tab.cost')}
            </TabsTrigger>
            {!isSnapshot && (
              <TabsTrigger value="runs">{t('settings.tab.runHistory')}</TabsTrigger>
            )}
          </TabsList>

          <div className="flex-1 overflow-y-auto px-4 pb-4">
            {!isSnapshot && (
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
            )}
            {!isSnapshot && (
              <TabsContent value="settings">
                <SettingsTab
                  organizationId={props.organizationId}
                  flowId={props.flowId}
                  flowName={props.flow.name}
                  flowFailureContact={props.flowFailureContact}
                />
              </TabsContent>
            )}
            <TabsContent value="history">
              <HistoryTab
                orgId={props.organizationId}
                flowId={props.flowId}
                publishedVersionId={props.publishedVersionId}
                draftVersionId={props.draftVersionId}
                canPublish={props.canPublish}
                readOnly={isSnapshot}
                activeVersionId={props.activeVersionId}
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
                  {t('settings.noCostBearing')}
                </p>
              )}
            </TabsContent>
            {!isSnapshot && (
              <TabsContent value="runs">
                <RunHistoryTab
                  orgId={props.organizationId}
                  flowId={props.flowId}
                  dirty={props.dirty ?? false}
                  onSave={props.onSave ?? (() => Promise.resolve())}
                  onDiscard={props.onDiscard ?? (() => undefined)}
                />
              </TabsContent>
            )}
          </div>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}
