import { useEffect, useMemo } from 'react';
import { RefreshCw } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { DropdownInputDTO } from '@kineticflux/shared-dto/dist/components/component.dto';
import { useDropdownOptions } from '@/api/components/useDropdownOptions';

interface Props {
  def: DropdownInputDTO;
  value: string;
  onChange: (v: string) => void;
  /**
   * Called instead of `onChange` when the component auto-corrects a value
   * that is not in the current options list (e.g. on first render when the
   * stored value is empty, or when dynamic options reload and drop a stale
   * selection). Callers that track "user made an edit" dirty state should
   * supply this so the auto-correction does not falsely mark the canvas dirty.
   * Falls back to `onChange` when omitted.
   */
  onNormalize?: (v: string) => void;
  nodeData: Record<string, unknown>;
  orgId: string;
  componentName: string;
}

export function DropdownInput({ def, value, onChange, onNormalize, nodeData, orgId, componentName }: Props) {
  const { t } = useTranslation('canvas');
  const activeWhenMatches = useMemo(() => {
    if (!def.loadOptions) return false; // no loadOptions declared → no fetching
    if (!def.loadOptions.activeWhen) return true; // declared but no gating → always active
    return Object.entries(def.loadOptions.activeWhen).every(([k, v]) => nodeData[k] === v);
  }, [def.loadOptions, nodeData]);

  const loadOpts = useDropdownOptions({
    orgId,
    componentName,
    inputName: def.name,
    inputs: nodeData,
    enabled: activeWhenMatches && def.loadOptions !== undefined,
  });

  // Determine the option list shown right now.
  const options = useMemo<string[]>(() => {
    if (loadOpts.data?.options) return loadOpts.data.options.map((o) => o.value);
    if (def.dependsOn?.length && def.optionsByDep && def.dependsOn[0] !== undefined) {
      const depKey = def.dependsOn[0];
      const depVal = nodeData[depKey];
      if (typeof depVal === 'string' && def.optionsByDep[depVal]) {
        return def.optionsByDep[depVal];
      }
    }
    return def.options;
  }, [loadOpts.data, def, nodeData]);

  // If the current value isn't in the options list, reset to the first option.
  // Use `onNormalize` when provided so callers can distinguish auto-corrections
  // from deliberate user edits (e.g. the node inspector panel avoids marking
  // the canvas dirty for this system-driven correction).
  useEffect(() => {
    if (options.length > 0 && !options.includes(value)) {
      (onNormalize ?? onChange)(options[0]!);
    }
  }, [options, value, onChange, onNormalize]);

  return (
    <div className="flex items-center gap-1">
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="flex-1 rounded border border-input bg-card-bg text-fg px-1.5 py-1 text-[11px]"
        disabled={loadOpts.isLoading}
      >
        {options.map((opt) => (
          <option key={opt} value={opt}>{opt}</option>
        ))}
      </select>
      {def.loadOptions && activeWhenMatches && (
        <button
          type="button"
          onClick={() => void loadOpts.refetch()}
          aria-label={t('input.refreshOptions')}
          title={t('input.refreshOptions')}
          className="rounded p-1 text-muted-fg hover:bg-muted hover:text-fg"
          disabled={loadOpts.isFetching}
        >
          <RefreshCw size={12} className={loadOpts.isFetching ? 'animate-spin' : undefined} />
        </button>
      )}
      {loadOpts.isError && (
        <span role="alert" className="text-[10px] text-red-600 dark:text-red-400">{t('input.failedToLoad')}</span>
      )}
    </div>
  );
}
