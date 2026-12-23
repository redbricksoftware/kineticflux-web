import { describe, expect, it, vi } from 'vitest';
import type { TFunction } from 'i18next';
import { runErrorText } from './runErrors';

const t = vi.fn((key: string, opts?: { ns?: string }) => `${opts?.ns}:${key}`) as unknown as TFunction;

describe('runErrorText', () => {
  it('has words for a secret that a flow may not use', () => {
    expect(runErrorText({ message: 'svc resolve-secrets 403: {"code":"SECRET_RESERVED","message":"This secret belongs to a connection, Assist or billing"}' }, t)).toBe('errors:secretReserved');
  });

  it('leaves every other error alone', () => {
    for (const error of [null, undefined, {}, { message: 'VAULT_LOCKED' }, { message: 7 }]) expect(runErrorText(error, t)).toBeUndefined();
  });
});
