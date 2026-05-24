import { VersionHistoryView } from '@/pages/FlowsCanvasPage/VersionHistoryPanel';

export interface HistoryTabProps {
  orgId: string;
  flowId: string;
  publishedVersionId: string | null;
  draftVersionId: string | null;
  canPublish: boolean;
  readOnly?: boolean;
  activeVersionId?: string;
}

export function HistoryTab(props: HistoryTabProps) {
  return <VersionHistoryView {...props} />;
}
