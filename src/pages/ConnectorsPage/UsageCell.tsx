import { ChevronDown } from 'lucide-react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import type { ConnectorInstanceUsageDTO } from '@/api/connectors';

interface UsageCellProps {
  usage: ConnectorInstanceUsageDTO | undefined;
  isLoading: boolean;
}

export function UsageCell({ usage, isLoading }: UsageCellProps) {
  const { t } = useTranslation('settings');

  if (isLoading) {
    return (
      <td className="px-4 py-3 text-sm text-muted-fg/60">…</td>
    );
  }

  if (!usage || usage.flowCount === 0) {
    return <td className="px-4 py-3 text-sm text-muted-fg/60">—</td>;
  }

  const label = t('connectors.usage.flowCount', { count: usage.flowCount });

  return (
    <td className="px-4 py-3 text-sm">
      <details className="group inline-block">
        <summary className="cursor-pointer list-none inline-flex items-center gap-1 text-muted-fg hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded">
          {label}
          <ChevronDown
            size={12}
            className="transition-transform group-open:rotate-180"
            aria-hidden="true"
          />
        </summary>
        <div className="absolute z-10 mt-1 w-80 rounded-md border border-border bg-bg p-2 shadow-md">
          <ul className="flex flex-col gap-2">
            {usage.flows.map((flow) => (
              <li key={flow.flowId} className="text-xs">
                <Link
                  to={`/flows/${flow.flowId}`}
                  className="block font-medium text-fg hover:underline"
                >
                  {flow.flowName}
                </Link>
                {flow.vertexNames.length > 0 && (
                  <p className="text-muted-fg pl-2">{flow.vertexNames.join(', ')}</p>
                )}
              </li>
            ))}
          </ul>
        </div>
      </details>
    </td>
  );
}
