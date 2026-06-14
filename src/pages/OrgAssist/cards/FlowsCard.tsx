import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { Badge } from '@/components/ui';
import type { ListFlowsResult } from './cardTypes';

interface FlowsCardProps {
  result: ListFlowsResult;
}

export function FlowsCard({ result }: FlowsCardProps) {
  const { t } = useTranslation('org-assist');
  const { flows, nextCursor } = result;

  return (
    <div className="my-2 rounded-lg border border-border bg-card-bg shadow-sm overflow-hidden">
      <div className="px-3 py-2 border-b border-border text-xs font-semibold text-muted-fg uppercase tracking-wide">
        {t('cards.flows.header')}
      </div>
      {flows.length === 0 ? (
        <p className="px-3 py-3 text-sm text-muted-fg">{t('cards.flows.empty')}</p>
      ) : (
        <ul className="divide-y divide-border">
          {flows.map((flow) => (
            <li key={flow.flowId} className="flex items-center justify-between px-3 py-2 hover:bg-muted/40 transition-colors">
              <Link
                to={`/flows/${flow.flowId}`}
                className="text-sm font-medium text-primary hover:underline truncate max-w-[70%]"
              >
                {flow.name}
              </Link>
              {flow.isActive != null && (
                <Badge
                  color={flow.isActive ? 'green' : 'zinc'}
                  aria-label={flow.isActive ? t('cards.flows.active') : t('cards.flows.inactive')}
                >
                  {flow.isActive ? t('cards.flows.active') : t('cards.flows.inactive')}
                </Badge>
              )}
            </li>
          ))}
        </ul>
      )}
      {nextCursor !== null && (
        <p className="px-3 py-2 text-xs text-muted-fg border-t border-border">
          {t('cards.flows.moreAvailable')}
        </p>
      )}
    </div>
  );
}
