import { useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { formatPathSteps, type PathStep } from '@kineticflux/shared-dto/template-expressions/grammar';
import { useLastRunOutput } from '@/api/flows/useLastRunOutput';

interface ManifestOutput {
  name: string;
  displayName: string;
  type: string;
}

interface FieldEntry {
  path: PathStep[];
  displayName: string;
  type: string;
  dynamic: boolean;
}

/** A template with one of these is refused (shared-dto's parser). */
const FORBIDDEN_NAMES: ReadonlySet<string> = new Set(['__proto__', 'constructor', 'prototype']);

const stepsOf = (names: string[]): PathStep[] => names.map((name) => ({ kind: 'prop', name }));

const isSamePath = (a: PathStep[], b: PathStep[]): boolean => formatPathSteps(a) === formatPathSteps(b);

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
  // triggers the reset check. `asked` is scoped to the active node —
  // switching to a different node resets it to false so the query is NOT
  // re-issued automatically for the new node (the user must click Refresh).
  const [prevNodeId, setPrevNodeId] = useState<string | null | undefined>(undefined);
  const [asked, setAsked] = useState(false);

  if (prevNodeId !== selectedNodeId) {
    setPrevNodeId(selectedNodeId);
    setAsked(false);
  }

  const { data: lastRunData, isFetching, isError, refetch } = useLastRunOutput({
    orgId,
    flowId,
    vertexId: selectedNodeId ?? '',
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
    path: stepsOf(o.name.split('.')), // "parent.item" is an item of parent
    displayName: o.displayName,
    type: o.type,
    dynamic: false,
  }));

  // Merge dynamic top-level keys from last-run output JSON.
  // Such a key is one step, whatever it holds: "user.name" becomes {{node['user.name']}}
  // and not a name of a user (web-25-F2).
  const output = lastRunData?.outputJson;
  // The step gave these as well, though their values were too large to keep.
  const notKept = lastRunData?.notKept?.fields ?? [];
  const runtimeKeys = [...(output && typeof output === 'object' && !Array.isArray(output) ? Object.keys(output) : []), ...notKept];
  for (const key of runtimeKeys) {
    const path = stepsOf([key]);
    if (!FORBIDDEN_NAMES.has(key) && !fields.some((f) => isSamePath(f.path, path))) {
      fields.push({ path, displayName: key, type: t('dynamic_type'), dynamic: true });
    }
  }

  return (
    <div className="flex flex-col h-full">
      <div className="flex items-center justify-between px-3 py-1.5 border-b border-border">
        <span className="text-[10px] font-medium text-muted-fg uppercase tracking-wide">
          {t('field_tree_label')}
        </span>
        {!hideRefresh && (
          <button
            type="button"
            onClick={() => {
              setAsked(true);
              void refetch();
            }}
            disabled={isFetching}
            title={t('refresh_from_last_run')}
            className="flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] text-muted-fg hover:bg-muted hover:text-fg disabled:opacity-50"
          >
            <RefreshCw size={10} className={isFetching ? 'animate-spin' : ''} />
            {t('refresh_from_last_run')}
          </button>
        )}
      </div>

      {isError && (
        <p className="px-3 py-1.5 text-[10px] text-amber-600 dark:text-amber-400">
          {t('refresh_failed')}
        </p>
      )}

      {asked && !isFetching && !isError && lastRunData?.notKept && (
        <p className="px-3 py-1.5 text-[10px] text-amber-600 dark:text-amber-400">
          {lastRunData.notKept.everything ? t('output_not_kept') : t('fields_not_kept', { fields: notKept.join(', ') })}
        </p>
      )}

      {asked && !isFetching && !isError && !output && !lastRunData?.notKept && (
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
          <li key={formatPathSteps(field.path)}>
            <button
              type="button"
              onClick={() => onSelectPath(field.path)}
              className={[
                'w-full flex items-center justify-between rounded px-3 py-1.5 text-left text-[11px] transition-colors',
                isSamePath(field.path, selectedPath)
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
