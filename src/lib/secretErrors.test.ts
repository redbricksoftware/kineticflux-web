import { describe, expect, it } from 'vitest';
import type { TFunction } from 'i18next';
import { makeAxiosError } from '@/test/makeAxiosError';
import { messageFor } from './httpError';

const t = ((key: string, opts?: { ns?: string }) => `${opts?.ns}:${key}`) as unknown as TFunction;

describe('messageFor a secret that svc refuses (svc-944-05)', () => {
  it('has words for one that belongs to a connection, Assist or billing', () => {
    for (const status of [403, 422]) expect(messageFor(makeAxiosError(status, { code: 'SECRET_RESERVED', message: 'raw' }), t)).toBe('errors:secretReserved');
  });

  it('has words for the secrets that a flow must not have', () => {
    expect(messageFor(makeAxiosError(422, { message: 'raw', invalidSecretRefIds: ['a'] }), t)).toBe('errors:secretsNotForFlow');
    expect(messageFor(makeAxiosError(422, { message: 'raw', invalidSecretRefIds: [] }), t)).toBe('raw');
  });
});
