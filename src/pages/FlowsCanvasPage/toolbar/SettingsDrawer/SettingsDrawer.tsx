import { useState } from 'react';
import { X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Dialog, DialogTitle, DialogBody, IconButton } from '@/components/ui';
import { Tabs, TabList, Tab, TabPanels, TabPanel } from '@/components/ui';
import type { FlowGraph } from '@kineticflux/shared-dto/runs/flow.entity';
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
    // Optional so pre-existing callers (and their test fixtures) that predate
    // AUTODIAG Task 8 keep compiling — SettingsTab applies the real defaults
    // (false / 1h) below.
    autoDiagnoseEnabled?: boolean;
    autoDiagnoseCooldownHours?: number;
  };
  flowFailureContact: string | null;
  draftVersionId: string | null;
  publishedVersionId: string | null;
  flowDataForEstimate: FlowGraph;
  mode?: 'edit' | 'snapshot';
  activeVersionId?: string;
  dirty?: boolean;
  onSave?: () => Promise<boolean>;
  onDiscard?: () => void;
}

export function SettingsDrawer(props: SettingsDrawerProps) {
  const { t } = useTranslation('canvas');
  const { open, onClose, hasCostBearing } = props;
  const mode = props.mode ?? 'edit';
  const isSnapshot = mode === 'snapshot';

  type SnapshotTab = 'history' | 'cost';
  type EditTab = 'info' | 'settings' | 'history' | 'cost' | 'runs';
  type TabId = SnapshotTab | EditTab;

  // Build the ordered tab list for this mode, then use index-based Tabs.
  const tabs: ReadonlyArray<TabId> = isSnapshot
    ? (['history', 'cost'] as const)
    : (['info', 'settings', 'history', 'cost', 'runs'] as const);
  // defaultIdx is always 0 for both modes (history=0 for snapshot, info=0 for edit).
  const [activeIdx, setActiveIdx] = useState(0);

  return (
    <Dialog open={open} onClose={onClose} size="lg">
      <div className="flex items-center justify-between gap-2">
        <DialogTitle>{t('settings.title')}</DialogTitle>
        <IconButton
          type="button"
          onClick={onClose}
          aria-label={t('common:actions.close')}
          title={t('common:actions.close')}
        >
          <X data-slot="icon" size={16} aria-hidden="true" />
        </IconButton>
      </div>
      <DialogBody className="p-0 flex flex-col min-h-0">
        <Tabs selectedIndex={activeIdx} onChange={setActiveIdx} className="flex flex-1 flex-col min-h-0">
          <TabList className="px-4">
            {tabs.includes('info') && <Tab>{t('settings.tab.info')}</Tab>}
            {tabs.includes('settings') && <Tab>{t('settings.tab.settings')}</Tab>}
            {tabs.includes('history') && <Tab>{t('settings.tab.history')}</Tab>}
            {tabs.includes('cost') && (
              <Tab aria-disabled={!hasCostBearing}>
                <span title={hasCostBearing ? undefined : t('settings.tab.cost.disabled')}>
                  {t('settings.tab.cost')}
                </span>
              </Tab>
            )}
            {tabs.includes('runs') && <Tab>{t('settings.tab.runHistory')}</Tab>}
          </TabList>

          <div className="flex-1 overflow-y-auto px-4 pb-4">
            <TabPanels>
              {tabs.map((tab) => (
                <TabPanel key={tab}>
                  {tab === 'info' && (
                    <InfoTab
                      organizationId={props.organizationId}
                      flowId={props.flowId}
                      initialName={props.flow.name}
                      initialDescription={props.flow.description}
                      initialIcon={props.flow.icon}
                      initialGradient={props.flow.gradient}
                      onCancel={onClose}
                    />
                  )}
                  {tab === 'settings' && (
                    <SettingsTab
                      organizationId={props.organizationId}
                      flowId={props.flowId}
                      flowName={props.flow.name}
                      flowFailureContact={props.flowFailureContact}
                      autoDiagnoseEnabled={props.flow.autoDiagnoseEnabled ?? false}
                      autoDiagnoseCooldownHours={props.flow.autoDiagnoseCooldownHours ?? 1}
                    />
                  )}
                  {tab === 'history' && (
                    <HistoryTab
                      orgId={props.organizationId}
                      flowId={props.flowId}
                      publishedVersionId={props.publishedVersionId}
                      draftVersionId={props.draftVersionId}
                      canPublish={props.canPublish}
                      readOnly={isSnapshot}
                      activeVersionId={props.activeVersionId}
                      hasUnsavedChanges={props.dirty}
                    />
                  )}
                  {tab === 'cost' && (
                    props.hasCostBearing ? (
                      <CostTab
                        orgId={props.organizationId}
                        flowId={props.flowId}
                        flowData={props.flowDataForEstimate}
                      />
                    ) : (
                      <p className="text-sm text-muted-foreground">
                        {t('settings.noCostBearing')}
                      </p>
                    )
                  )}
                  {tab === 'runs' && (
                    <RunHistoryTab
                      orgId={props.organizationId}
                      flowId={props.flowId}
                      dirty={props.dirty ?? false}
                      onSave={props.onSave ?? (() => Promise.resolve(true))}
                      onDiscard={props.onDiscard ?? (() => undefined)}
                    />
                  )}
                </TabPanel>
              ))}
            </TabPanels>
          </div>
        </Tabs>
      </DialogBody>
    </Dialog>
  );
}
