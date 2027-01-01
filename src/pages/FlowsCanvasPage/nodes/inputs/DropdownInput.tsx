import { useEffect, useId, useLayoutEffect, useMemo, useRef } from 'react';
import { RefreshCw } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { DropdownInputDTO } from '@kineticflux/shared-dto/components/component.dto';
import { useDropdownOptions } from '@/api/components/useDropdownOptions';

interface Props {
  def: DropdownInputDTO;
  value: string;
  /** `undefined`: the person emptied an optional choice. */
  onChange: (v: string | undefined) => void;
  /**
   * Called instead of `onChange` when the component auto-corrects a value
   * that is not in the current options list (e.g. on first render when the
   * stored value is empty and there is a default, or when the choice that the list depends on changed). Callers that track "user made an edit" dirty state should
   * supply this so the auto-correction does not falsely mark the canvas dirty.
   * Falls back to `onChange` when omitted.
   */
  onNormalize?: (v: string) => void;
  nodeData: Record<string, unknown>;
  orgId: string;
  /** The id of the manifest, by which svc knows the component, not its `name`. */
  componentId: string;
  /** Optional display labels keyed by raw option value (wire value stays unchanged). */
  optionLabels?: Readonly<Record<string, string>>;
}

export function DropdownInput({ def, value, onChange, onNormalize, nodeData, orgId, componentId, optionLabels }: Props) {
  const { t } = useTranslation('canvas');
  const activeWhenMatches = useMemo(() => {
    if (!def.loadOptions) return false; // no loadOptions declared → no fetching
    if (!def.loadOptions.activeWhen) return true; // declared but no gating → always active
    return Object.entries(def.loadOptions.activeWhen).every(([k, v]) => nodeData[k] === v);
  }, [def.loadOptions, nodeData]);

  // Extract only the dependsOn fields for the loadOptions query key so
  // changes to unrelated fields (e.g. auto-correcting `model`) don't
  // invalidate the cache and trigger a refetch cycle.
  const relevantInputs = useMemo(() => {
    if (!def.dependsOn?.length) return nodeData;
    const result: Record<string, unknown> = {};
    for (const key of def.dependsOn) {
      if (key in nodeData) result[key] = nodeData[key];
    }
    return result;
  }, [def.dependsOn, nodeData]);

  const loadOpts = useDropdownOptions({
    orgId,
    componentId,
    inputName: def.name,
    inputs: relevantInputs,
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

  // Stable refs for the onChange/onNormalize callbacks so the auto-correction
  // effect doesn't re-fire on every render (the inline closures from
  // renderInput are recreated each time NodeInputForm maps over inputs).
  // useLayoutEffect runs synchronously after the DOM mutation and before paint,
  // ensuring the ref is always up to date by the time the auto-correction
  // effect reads it. The callback identities (onChange, onNormalize) are the
  // only values that matter here — listing them in deps is the ESLint-safe way.
  const onChangeRef = useRef(onChange);
  const onNormalizeRef = useRef(onNormalize);
  useLayoutEffect(() => {
    onChangeRef.current = onChange;
    onNormalizeRef.current = onNormalize;
  }, [onChange, onNormalize]);

  // Unset means something for these, such as "keep unchanged", so nothing is ever
  // chosen for the person here: a first option would go to the vendor on each run.
  const mayBeEmpty = !def.required && def.value === undefined;

  // The server may know values that are in no list here. Until it has answered, and
  // when it cannot, the value is neither replaced nor hidden.
  const optionsUnknown = def.loadOptions !== undefined && activeWhenMatches && !loadOpts.data;

  // A list from the server is no proof that a stored value is wrong: without a connection, or
  // when the vendor cannot be reached, svc answers with a list of its own.
  const loads = def.loadOptions !== undefined && activeWhenMatches;
  const dependsOnNow = JSON.stringify([activeWhenMatches, ...(def.dependsOn ?? []).map((key) => nodeData[key] ?? null)]);
  const seen = useRef({ dependsOn: dependsOnNow, value, outdated: false });

  // A saved value that is no longer offered stays until somebody chooses another: opening a step
  // changes nothing (web-933-02). If there is none, or the choice that it depends on has changed,
  // it becomes the default, or the first option; without a default it is empty, for the person to choose (D131).
  // Use `onNormalize` when provided so callers can distinguish auto-corrections
  // from deliberate user edits (e.g. the node inspector panel avoids marking
  // the canvas dirty for this system-driven correction).
  useEffect(() => {
    const last = seen.current;
    const outdated = last.value === value && (last.outdated || last.dependsOn !== dependsOnNow);
    seen.current = { dependsOn: dependsOnNow, value, outdated };
    if (value !== '' && !outdated) return;
    if (mayBeEmpty || optionsUnknown || options.length === 0 || options.includes(value)) return;
    const next = def.value === undefined ? '' : options.includes(def.value) ? def.value : options[0]!;
    if (next !== value) (onNormalizeRef.current ?? onChangeRef.current)(next);
  }, [mayBeEmpty, optionsUnknown, options, value, dependsOnNow, def.value]);

  const mustChoose = def.required && def.value === undefined;
  const isListed = value === '' || options.includes(value);
  const isGone = !isListed && !loads;
  const goneId = useId();

  return (
    <div className="flex flex-wrap items-center gap-1">
      <select
        value={value}
        onChange={(e) => onChange(e.target.value || undefined)}
        className="flex-1 rounded border border-input bg-card-bg text-fg px-1.5 py-1 text-[11px]"
        disabled={loadOpts.isLoading}
        aria-invalid={isGone || undefined}
        aria-describedby={isGone ? goneId : undefined}
      >
        {mustChoose ? value === '' && <option value="">{t('input.choose')}</option> : (mayBeEmpty || (optionsUnknown && value === '')) && <option value="">{t('input.notSet')}</option>}
        {!isListed && <option value={value}>{optionLabels?.[value] ?? value}</option>}
        {options.map((opt) => (
          <option key={opt} value={opt}>{optionLabels?.[opt] ?? opt}</option>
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
      {isGone && <span id={goneId} className="w-full text-[10px] text-amber-700 dark:text-amber-400">{t('input.notOffered', { value })}</span>}
    </div>
  );
}
