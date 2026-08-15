import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import type { ComponentManifestDTO } from '@kineticflux/shared-dto/components/component.dto';
import { ComponentKindENUM } from '@kineticflux/shared-dto/enums/index';
import { useConnectorInstances } from '../../../api/connectors/useConnectorInstances';

/** Must match runner's actionSchema.nameOverride: /^[a-zA-Z0-9_-]+$/ */
const TOOL_NAME_RE = /^[a-zA-Z0-9_-]+$/;

function isValidToolName(value: string): boolean {
  return value === '' || TOOL_NAME_RE.test(value);
}

interface SelectedAction {
  componentName: string;
  nameOverride?: string;
  descriptionOverride?: string;
}

interface Props {
  data: Record<string, unknown>;
  organizationId: string;
  onChange: (inputName: string, value: unknown) => void;
  manifestsById?: ReadonlyMap<string, ComponentManifestDTO>;
  /**
   * When true (no FLOW_EDIT / flow locked by another editor / platform-admin
   * support view) every editable control is disabled so the config can't be
   * mutated (which would also dirty the canvas). Mirrors NodeInputForm /
   * LlmModelSourceConfigPanel. (nodeeditorpa-1-1)
   */
  readOnly?: boolean;
}

export function ConnectorToolsetConfigPanel({ data, organizationId, onChange, manifestsById, readOnly = false }: Props) {
  const { t } = useTranslation('canvas');
  const { data: instances } = useConnectorInstances(organizationId);

  const vendor = typeof data.vendor === 'string' ? data.vendor : '';
  const connectorInstanceId =
    typeof data.connectorInstanceId === 'string' ? data.connectorInstanceId : '';
  const actions: SelectedAction[] = Array.isArray(data.actions)
    ? (data.actions as SelectedAction[])
    : [];

  const allManifests = useMemo(
    () => Array.from(manifestsById?.values() ?? []),
    [manifestsById],
  );

  // Vendors that have ≥1 tool-eligible action AND ≥1 connector instance in this org.
  const vendorOptions = useMemo(() => {
    const eligibleVendors = new Set(
      allManifests
        .filter((m) => m.kind === ComponentKindENUM.ACTION && m.toolEligible !== false)
        .map((m) => m.vendor),
    );
    const instanceVendors = new Set((instances ?? []).map((i) => i.connectorVendor));
    return [...eligibleVendors].filter((v) => instanceVendors.has(v)).sort();
  }, [allManifests, instances]);

  const vendorInstances = useMemo(
    () => (instances ?? []).filter((i) => i.connectorVendor === vendor),
    [instances, vendor],
  );

  const eligibleActions = useMemo(
    () =>
      allManifests
        .filter(
          (m) =>
            m.vendor === vendor &&
            m.kind === ComponentKindENUM.ACTION &&
            m.toolEligible !== false,
        )
        .sort((a, b) => a.displayName.localeCompare(b.displayName)),
    [allManifests, vendor],
  );

  function setVendor(v: string) {
    onChange('vendor', v);
    onChange('connectorInstanceId', '');
    onChange('actions', []);
  }

  function toggleAction(componentName: string, checked: boolean) {
    const next = checked
      ? [...actions, { componentName }]
      : actions.filter((a) => a.componentName !== componentName);
    onChange('actions', next);
  }

  function patchAction(componentName: string, patch: Partial<SelectedAction>) {
    onChange(
      'actions',
      actions.map((a) => (a.componentName === componentName ? { ...a, ...patch } : a)),
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {/* Connector (vendor) */}
      <label className="flex flex-col gap-1">
        <span className="text-xs font-medium text-fg">
          {t('connectorToolset.vendor.label')}
        </span>
        <select
          className="rounded border border-border bg-card-bg px-2 py-1 text-sm text-fg pointer-events-auto disabled:opacity-50 disabled:cursor-not-allowed"
          value={vendor}
          onChange={(e) => setVendor(e.target.value)}
          disabled={readOnly}
        >
          <option value="">{t('connectorToolset.vendor.placeholder')}</option>
          {vendorOptions.map((v) => (
            <option key={v} value={v}>
              {v}
            </option>
          ))}
        </select>
      </label>

      {/* Connection */}
      {vendor && (
        <label className="flex flex-col gap-1">
          <span className="text-xs font-medium text-fg">
            {t('connectorToolset.instance.label')}
          </span>
          <select
            className="rounded border border-border bg-card-bg px-2 py-1 text-sm text-fg pointer-events-auto disabled:opacity-50 disabled:cursor-not-allowed"
            value={connectorInstanceId}
            onChange={(e) => onChange('connectorInstanceId', e.target.value)}
            disabled={readOnly}
          >
            <option value="">{t('connectorToolset.instance.placeholder')}</option>
            {vendorInstances.map((i) => (
              <option key={i.connectorInstanceId} value={i.connectorInstanceId}>
                {i.name}
              </option>
            ))}
          </select>
        </label>
      )}

      {/* Actions */}
      {vendor && (
        <div className="flex flex-col gap-2">
          <span className="text-xs font-medium text-fg">
            {t('connectorToolset.actions.label')}
          </span>
          {eligibleActions.length === 0 && (
            <p className="text-xs italic text-muted-fg">
              {t('connectorToolset.actions.empty')}
            </p>
          )}
          {eligibleActions.map((m) => {
            const selected = actions.find((a) => a.componentName === m.name);
            return (
              <div key={m.componentId} className="rounded border border-border p-2">
                <label className="flex items-center gap-2 pointer-events-auto">
                  <input
                    type="checkbox"
                    checked={Boolean(selected)}
                    onChange={(e) => toggleAction(m.name, e.target.checked)}
                    disabled={readOnly}
                    className="pointer-events-auto disabled:opacity-50 disabled:cursor-not-allowed"
                  />
                  <span className="text-sm text-fg">{m.displayName}</span>
                  <span
                    className={[
                      'ml-auto rounded px-1.5 py-0.5 text-[10px] font-medium',
                      m.mutating === false
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-amber-100 text-amber-900',
                    ].join(' ')}
                  >
                    {m.mutating === false
                      ? t('connectorToolset.badge.read')
                      : t('connectorToolset.badge.write')}
                  </span>
                </label>
                {selected && (
                  <div className="mt-2 flex flex-col gap-1 pl-6">
                    {(() => {
                      const nameVal = selected.nameOverride ?? '';
                      const nameInvalid = nameVal !== '' && !isValidToolName(nameVal);
                      return (
                        <>
                          <input
                            className={[
                              'rounded border bg-card-bg px-2 py-1 text-xs text-fg pointer-events-auto disabled:opacity-50 disabled:cursor-not-allowed',
                              nameInvalid ? 'border-red-500' : 'border-border',
                            ].join(' ')}
                            placeholder={t('connectorToolset.override.namePlaceholder', {
                              name: `${m.vendor}_${m.name}`,
                            })}
                            value={nameVal}
                            onChange={(e) =>
                              patchAction(m.name, { nameOverride: e.target.value || undefined })
                            }
                            disabled={readOnly}
                          />
                          {nameInvalid && (
                            <p className="text-[10px] text-red-600">
                              {t('connectorToolset.override.nameInvalid')}
                            </p>
                          )}
                        </>
                      );
                    })()}
                    <textarea
                      className="rounded border border-border bg-card-bg px-2 py-1 text-xs text-fg pointer-events-auto disabled:opacity-50 disabled:cursor-not-allowed"
                      placeholder={t('connectorToolset.override.descPlaceholder')}
                      value={selected.descriptionOverride ?? ''}
                      onChange={(e) =>
                        patchAction(m.name, {
                          descriptionOverride: e.target.value || undefined,
                        })
                      }
                      disabled={readOnly}
                    />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
