import { Pencil, Trash2 } from 'lucide-react';
import type { ConnectorInstanceRowDTO } from '@/api/connectors';
import { ConnectorStatusENUM } from '@kineticflux/shared-dto/dist/shared/enums';

interface ConnectorInstanceRowProps {
  instance: ConnectorInstanceRowDTO;
  canManage: boolean;
  onEdit: (instance: ConnectorInstanceRowDTO) => void;
  onDelete: (instance: ConnectorInstanceRowDTO) => void;
}

function formatRelativeTime(iso: string | null): string {
  if (!iso) return 'Never';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  const diff = Date.now() - date.getTime();
  const minutes = Math.floor(diff / 60_000);
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}d ago`;
  return date.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}

function StatusBadge({ status }: { status: ConnectorStatusENUM }) {
  if (status === ConnectorStatusENUM.DEPRECATED) {
    return (
      <span className="inline-flex items-center rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-medium text-amber-800 dark:bg-amber-900/30 dark:text-amber-400">
        Deprecated
      </span>
    );
  }
  if (status === ConnectorStatusENUM.ALPHA || status === ConnectorStatusENUM.BETA) {
    return (
      <span className="inline-flex items-center rounded-full bg-blue-100 px-2 py-0.5 text-[10px] font-medium text-blue-800 dark:bg-blue-900/30 dark:text-blue-400">
        {status}
      </span>
    );
  }
  return null;
}

export function ConnectorInstanceRow({
  instance,
  canManage,
  onEdit,
  onDelete,
}: ConnectorInstanceRowProps) {
  return (
    <tr className="border-b border-border last:border-0 hover:bg-muted/30">
      <td className="px-4 py-3">
        <div className="flex flex-col gap-0.5">
          <span className="font-medium text-sm text-fg">{instance.name}</span>
          {!instance.enabled && (
            <span className="text-[10px] font-medium text-destructive">Disabled</span>
          )}
        </div>
      </td>
      <td className="px-4 py-3">
        <div className="flex items-center gap-2">
          <span className="text-sm text-muted-fg">{instance.connectorDisplayName}</span>
          <StatusBadge status={instance.connectorStatus} />
        </div>
      </td>
      <td className="px-4 py-3 text-sm text-muted-fg">
        {instance.secretRefId ? (
          <span className="font-mono text-xs text-muted-fg">Configured</span>
        ) : (
          <span className="text-muted-fg/60 text-xs">None</span>
        )}
      </td>
      <td className="px-4 py-3 text-sm text-muted-fg">
        {formatRelativeTime(instance.lastUsedAt)}
      </td>
      <td className="px-4 py-3 text-right">
        <div className="flex items-center justify-end gap-1">
          {canManage && (
            <>
              <button
                type="button"
                aria-label={`Edit ${instance.name}`}
                onClick={() => onEdit(instance)}
                className="rounded p-1 text-muted-fg hover:bg-muted hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Pencil size={14} />
              </button>
              <button
                type="button"
                aria-label={`Delete ${instance.name}`}
                onClick={() => onDelete(instance)}
                className="rounded p-1 text-muted-fg hover:bg-destructive/10 hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Trash2 size={14} />
              </button>
            </>
          )}
        </div>
      </td>
    </tr>
  );
}
