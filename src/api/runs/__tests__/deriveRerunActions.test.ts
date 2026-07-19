import { describe, it, expect } from 'vitest';
import { RerunInputModeENUM } from '@kineticflux/shared-dto/enums/flowRun.enum';
import type { RerunOptionsDTO } from '@kineticflux/shared-dto/runs/rerunOptions.dto';
import { deriveRerunActions } from '../deriveRerunActions';

function makeOptions(overrides: Partial<RerunOptionsDTO> = {}): RerunOptionsDTO {
  return {
    rerunnable: true,
    hasOriginalInputs: true,
    flowRequiresInput: false,
    flowRequiresInputOriginal: false,
    versionDiffers: false,
    flowDeleted: false,
    flowPublished: true,
    ...overrides,
  };
}

describe('deriveRerunActions', () => {
  it('returns null when options are undefined', () => {
    expect(deriveRerunActions(undefined)).toBeNull();
  });

  it('returns null when rerunnable is false', () => {
    const result = deriveRerunActions(makeOptions({ rerunnable: false, hasOriginalInputs: true, flowRequiresInput: false }));
    expect(result).toBeNull();
  });

  it('returns null when rerunnable is false even if other flags look actionable', () => {
    const result = deriveRerunActions(
      makeOptions({
        rerunnable: false,
        hasOriginalInputs: false,
        flowRequiresInput: false,
        flowDeleted: true,
      }),
    );
    expect(result).toBeNull();
  });

  it('hasOriginalInputs && flowRequiresInput -> single enabled "original" action', () => {
    const result = deriveRerunActions(makeOptions({ hasOriginalInputs: true, flowRequiresInput: true }));
    expect(result).not.toBeNull();
    expect(result!.actions).toEqual([
      {
        key: 'original',
        inputMode: RerunInputModeENUM.ORIGINAL,
        disabled: false,
      },
    ]);
  });

  it('hasOriginalInputs && !flowRequiresInput -> both "original" and "none" enabled', () => {
    const result = deriveRerunActions(makeOptions({ hasOriginalInputs: true, flowRequiresInput: false }));
    expect(result).not.toBeNull();
    expect(result!.actions).toEqual([
      {
        key: 'original',
        inputMode: RerunInputModeENUM.ORIGINAL,
        disabled: false,
      },
      {
        key: 'none',
        inputMode: RerunInputModeENUM.NONE,
        disabled: false,
      },
    ]);
  });

  it('!hasOriginalInputs && !flowRequiresInput -> single enabled "none" action', () => {
    const result = deriveRerunActions(makeOptions({ hasOriginalInputs: false, flowRequiresInput: false }));
    expect(result).not.toBeNull();
    expect(result!.actions).toEqual([
      {
        key: 'none',
        inputMode: RerunInputModeENUM.NONE,
        disabled: false,
      },
    ]);
  });

  it('!hasOriginalInputs && flowRequiresInput -> single disabled "none" action with reason key', () => {
    const result = deriveRerunActions(makeOptions({ hasOriginalInputs: false, flowRequiresInput: true }));
    expect(result).not.toBeNull();
    expect(result!.actions).toEqual([
      {
        key: 'none',
        inputMode: RerunInputModeENUM.NONE,
        disabled: true,
        disabledReasonKey: 'runs:rerun.requiresInputNoData',
      },
    ]);
  });

  it('needsVersionChoice is true when versionDiffers is true', () => {
    const result = deriveRerunActions(makeOptions({ versionDiffers: true }));
    expect(result!.needsVersionChoice).toBe(true);
  });

  it('needsVersionChoice is false when versionDiffers is false', () => {
    const result = deriveRerunActions(makeOptions({ versionDiffers: false }));
    expect(result!.needsVersionChoice).toBe(false);
  });

  it('canRunLatest is true when flowPublished is true', () => {
    const result = deriveRerunActions(makeOptions({ flowPublished: true }));
    expect(result!.canRunLatest).toBe(true);
  });

  it('canRunLatest is false when flowPublished is false', () => {
    const result = deriveRerunActions(makeOptions({ flowPublished: false }));
    expect(result!.canRunLatest).toBe(false);
  });

  it('flowRequiresInputOriginal is a straight passthrough of the preflight field (true)', () => {
    const result = deriveRerunActions(makeOptions({ flowRequiresInputOriginal: true }));
    expect(result!.flowRequiresInputOriginal).toBe(true);
  });

  it('flowRequiresInputOriginal is a straight passthrough of the preflight field (false)', () => {
    const result = deriveRerunActions(makeOptions({ flowRequiresInputOriginal: false }));
    expect(result!.flowRequiresInputOriginal).toBe(false);
  });

  it('needsVersionChoice and canRunLatest are independent of the action branch chosen', () => {
    const result = deriveRerunActions(
      makeOptions({
        hasOriginalInputs: false,
        flowRequiresInput: true,
        versionDiffers: true,
        flowPublished: false,
      }),
    );
    expect(result).not.toBeNull();
    expect(result!.needsVersionChoice).toBe(true);
    expect(result!.canRunLatest).toBe(false);
    expect(result!.actions).toEqual([
      {
        key: 'none',
        inputMode: RerunInputModeENUM.NONE,
        disabled: true,
        disabledReasonKey: 'runs:rerun.requiresInputNoData',
      },
    ]);
  });
});
