import { useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { PathStep } from '@kineticflux/shared-dto/template-expressions/grammar';
import { useLastRunOutput } from '@/api/flows/useLastRunOutput';

interface ManifestOutput {
  name: string;
  displayName: string;
  type: string;
}

interface FieldEntry {
  name: string;
  displayName: string;
  type: string;
  dynamic: boolean;
}

interface Props {
  selectedNodeId: string | null;
  manifestOutputs: ManifestOutput[];
  selectedPath: PathStep[];
  onSelectPath: (path: PathStep[]) => void;
  orgId: string;
  flowId: string;
  /** When true, hide the "Refresh from last run" button (e.g. for virtual nodes like $loop). */
  hideRefresh?: boolean;
}

export function FieldTree({
  selectedNodeId,
  manifestOutputs,
  selectedPath,
  onSelectPath,
  orgId,
  flowId,
  hideRefresh = false,
}: Props) {
  const { t } = useTranslation('template-picker');

  // PATTERN-RENDERSYNC: sentinel starts `undefined` so the first render always
  // triggers the reset check. refreshEnabled is scoped to the active node —
  // switching to a different node resets it to false so the query is NOT
  // re-issued automatically for the new node (the user must click Refresh).
  const [prevNodeId, setPrevNodeId] = useState<string | null | undefined>(undefined);
  const [refreshEnabled, setRefreshEnabled] = useState(false);

  if (prevNodeId !== selectedNodeId) {
    setPrevNodeId(selectedNodeId);
    setRefreshEnabled(false);
  }

  const { data: lastRunData, isLoading, isError } = useLastRunOutput({
    orgId,
    flowId,
    vertexId: selectedNodeId ?? '',
    enabled: refreshEnabled && Boolean(selectedNodeId),
  });

  if (!selectedNodeId) {
    return (
      <p className="px-3 py-4 text-[11px] text-muted-fg italic">
        {t('field_tree_empty')}
      </p>
    );
  }

  // Build combined field list: manifest outputs + dynamic keys from last run
  const fields: FieldEntry[] = manifestOutputs.map((o) => ({
    name: o.name,
    displayName: o.displayName,
    type: o.type,
    dynamic: false,
  }));

  // Merge dynamic top-level keys from last-run output JSON.
  // web-25-F2: skip keys that contain '.' — the template grammar has no
  // quoting/bracket form for dotted property names.  fieldNameToPathSteps()
  // below splits on '.' so a key like "user.name" would emit {{node.user.name}}
  // which resolves to a nested path, not the literal top-level key.  Omitting
  // such keys avoids building template expressions that silently resolve to
  // undefined at run time.
  if (lastRunData?.outputJson && typeof lastRunData.outputJson === 'object' && !Array.isArray(lastRunData.outputJson)) {
    const runtimeKeys = Object.keys(lastRunData.outputJson as Record<string, unknown>);
    for (const key of runtimeKeys) {
      if (key.includes('.')) continue; // not representable in the grammar (web-25-F2)
      if (!fields.some((f) => f.name === key)) {
        fields.push({ name: key, displayName: key, type: t('dynamic_type'), dynamic: true });
      }
    }
  }

  /** Build a PathStep array from a field name, supporting dotted paths like "parent.item". */
  function fieldNameToPathSteps(name: string): PathStep[] {
    return name.split('.').map((seg) => ({ kind: 'prop' as const, name: seg }));
  }

  const isSelected = (name: string) => {
    const steps = fieldNameToPathSteps(name);
    if (selectedPath.length !== steps.length) return false;
    return steps.every((step, i) => {
      const sp = selectedPath[i];
      return sp?.kind === 'prop' && step.kind === 'prop' && sp.name === step.name;
    });
  };

  return (
    <div className="flex flex-col h-full">
      <div className="flex items-center justify-between px-3 py-1.5 border-b border-border">
        <span className="text-[10px] font-medium text-muted-fg uppercase tracking-wide">
          {t('field_tree_label')}
        </span>
        {!hideRefresh && (
          <button
            type="button"
            onClick={() => setRefreshEnabled(true)}
            disabled={isLoading}
            title={t('refresh_from_last_run')}
            className="flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] text-muted-fg hover:bg-muted hover:text-fg disabled:opacity-50"
          >
            <RefreshCw size={10} className={isLoading ? 'animate-spin' : ''} />
            {t('refresh_from_last_run')}
          </button>
        )}
      </div>

      {isError && (
        <p className="px-3 py-1.5 text-[10px] text-amber-600 dark:text-amber-400">
          {t('refresh_failed')}
        </p>
      )}

      {refreshEnabled && !isLoading && !isError && !lastRunData?.outputJson && (
        <p className="px-3 py-1.5 text-[10px] text-muted-fg italic">
          {t('no_last_run')}
        </p>
      )}

      <ul className="flex flex-col gap-0.5 overflow-y-auto flex-1 py-1">
        {fields.length === 0 && (
          <li className="px-3 py-2 text-[11px] text-muted-fg italic">
            {t('field_tree_empty')}
          </li>
        )}
        {fields.map((field) => (
          <li key={field.name}>
            <button
              type="button"
              onClick={() => onSelectPath(fieldNameToPathSteps(field.name))}
              className={[
                'w-full flex items-center justify-between rounded px-3 py-1.5 text-left text-[11px] transition-colors',
                isSelected(field.name)
                  ? 'bg-indigo-100 dark:bg-indigo-900/40 text-indigo-700 dark:text-indigo-300 font-medium'
                  : 'text-fg hover:bg-muted',
              ].join(' ')}
            >
              <span>{field.displayName}</span>
              <span className={['text-[10px]', field.dynamic ? 'text-amber-500' : 'text-muted-fg'].join(' ')}>
                {field.type}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
