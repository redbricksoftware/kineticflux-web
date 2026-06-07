import { describe, it, expect, vi } from 'vitest';
import { getFlowInterface } from './useFlowInterface';

vi.mock('@/api/client', () => ({
  client: {
    get: vi.fn().mockResolvedValue({
      data: { callable: true, inputs: [], outputs: [], hash: 'h' },
    }),
  },
}));

describe('getFlowInterface', () => {
  it('fetches the interface', async () => {
    const r = await getFlowInterface('o1', 'f1');
    expect(r.callable).toBe(true);
  });
});
