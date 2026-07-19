import { RerunInputModeENUM } from '@kineticflux/shared-dto/enums/flowRun.enum';
import type { RerunOptionsDTO } from '@kineticflux/shared-dto/runs/rerunOptions.dto';

export interface RerunAction {
  key: 'original' | 'none';
  inputMode: RerunInputModeENUM;
  disabled: boolean;
  disabledReasonKey?: string;
}

export interface RerunActions {
  actions: RerunAction[];
  needsVersionChoice: boolean;
  canRunLatest: boolean;
  /** Straight passthrough of RerunOptionsDTO.flowRequiresInputOriginal — the
   *  version dialog uses it to gate versionMode=ORIGINAL for the inputMode=NONE
   *  action (final-review over-offer fix; not part of the action matrix above). */
  flowRequiresInputOriginal: boolean;
}

/**
 * Pure derivation of the rerun affordances for a run-detail's `rerunOptions`
 * preflight block (spec 2026-07-18-rerun-ux §web "Option derivation"). The
 * single source of these rules in web — svc re-validates on submit, so a
 * stale client-side read can only under- not over-offer actions.
 */
export function deriveRerunActions(o: RerunOptionsDTO | undefined): RerunActions | null {
  if (!o || !o.rerunnable) return null;

  const actions: RerunAction[] = [];

  if (o.hasOriginalInputs) {
    actions.push({ key: 'original', inputMode: RerunInputModeENUM.ORIGINAL, disabled: false });
  }

  if (o.hasOriginalInputs && !o.flowRequiresInput) {
    actions.push({ key: 'none', inputMode: RerunInputModeENUM.NONE, disabled: false });
  } else if (!o.hasOriginalInputs) {
    actions.push(
      o.flowRequiresInput
        ? {
            key: 'none',
            inputMode: RerunInputModeENUM.NONE,
            disabled: true,
            disabledReasonKey: 'runs:rerun.requiresInputNoData',
          }
        : { key: 'none', inputMode: RerunInputModeENUM.NONE, disabled: false },
    );
  }

  return {
    actions,
    needsVersionChoice: o.versionDiffers,
    canRunLatest: o.flowPublished,
    flowRequiresInputOriginal: o.flowRequiresInputOriginal,
  };
}
