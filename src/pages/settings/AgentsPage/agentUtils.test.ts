import { describe, it, expect } from 'vitest';
import {
  getConnectionStatus,
  formatRelativeTime,
  sortAgents,
  parseCidrLines,
} from './agentUtils';
import type { AgentResponseDto } from '@/api/agents';

const makeAgent = (overrides: Partial<AgentResponseDto> = {}): AgentResponseDto => ({
  agentId: 'a-1',
  organizationId: 'org-1',
  name: 'test',
  status: 'ACTIVE',
  runsMaxConcurrent: 5,
  createdDate: '2026-01-01T00:00:00Z',
  updatedDate: '2026-01-01T00:00:00Z',
  ...overrides,
});

describe('getConnectionStatus', () => {
  it('returns "pending" for PENDING_REGISTRATION', () => {
    expect(getConnectionStatus(makeAgent({ status: 'PENDING_REGISTRATION' }))).toBe('pending');
  });

  it('returns "revoked" for REVOKED', () => {
    expect(getConnectionStatus(makeAgent({ status: 'REVOKED' }))).toBe('revoked');
  });

  it('returns "connected" when lastConnectedAt is set and lastDisconnectedAt is null', () => {
    expect(
      getConnectionStatus(
        makeAgent({ lastConnectedAt: '2026-01-01T12:00:00Z', lastDisconnectedAt: null }),
      ),
    ).toBe('connected');
  });

  it('returns "connected" when lastConnectedAt > lastDisconnectedAt', () => {
    expect(
      getConnectionStatus(
        makeAgent({
          lastConnectedAt: '2026-01-01T12:00:00Z',
          lastDisconnectedAt: '2026-01-01T11:00:00Z',
        }),
      ),
    ).toBe('connected');
  });

  it('returns "disconnected" when lastDisconnectedAt > lastConnectedAt', () => {
    expect(
      getConnectionStatus(
        makeAgent({
          lastConnectedAt: '2026-01-01T11:00:00Z',
          lastDisconnectedAt: '2026-01-01T12:00:00Z',
        }),
      ),
    ).toBe('disconnected');
  });

  it('returns "disconnected" when neither timestamp is set on an ACTIVE agent', () => {
    expect(
      getConnectionStatus(makeAgent({ lastConnectedAt: null, lastDisconnectedAt: null })),
    ).toBe('disconnected');
  });
});

describe('formatRelativeTime', () => {
  it('formats seconds ago', () => {
    const now = Date.now();
    expect(formatRelativeTime(new Date(now - 30_000).toISOString())).toMatch(/30s ago/);
  });

  it('formats minutes ago', () => {
    const now = Date.now();
    expect(formatRelativeTime(new Date(now - 120_000).toISOString())).toMatch(/2m ago/);
  });

  it('formats hours ago', () => {
    const now = Date.now();
    expect(formatRelativeTime(new Date(now - 7_200_000).toISOString())).toMatch(/2h ago/);
  });

  it('returns empty string for null', () => {
    expect(formatRelativeTime(null)).toBe('');
  });
});

describe('sortAgents', () => {
  it('sorts ACTIVE before PENDING_REGISTRATION before REVOKED', () => {
    const agents = [
      makeAgent({ agentId: 'r', status: 'REVOKED', createdDate: '2026-01-03T00:00:00Z' }),
      makeAgent({ agentId: 'p', status: 'PENDING_REGISTRATION', createdDate: '2026-01-02T00:00:00Z' }),
      makeAgent({ agentId: 'a', status: 'ACTIVE', createdDate: '2026-01-01T00:00:00Z' }),
    ];
    const sorted = sortAgents(agents);
    expect(sorted.map((a) => a.agentId)).toEqual(['a', 'p', 'r']);
  });

  it('sorts within same status by createdDate descending', () => {
    const agents = [
      makeAgent({ agentId: 'old', status: 'ACTIVE', createdDate: '2026-01-01T00:00:00Z' }),
      makeAgent({ agentId: 'new', status: 'ACTIVE', createdDate: '2026-01-05T00:00:00Z' }),
    ];
    const sorted = sortAgents(agents);
    expect(sorted.map((a) => a.agentId)).toEqual(['new', 'old']);
  });
});

describe('parseCidrLines', () => {
  it('parses valid CIDRs', () => {
    const result = parseCidrLines('10.0.0.0/8\n172.16.0.0/12');
    expect(result.valid).toEqual(['10.0.0.0/8', '172.16.0.0/12']);
    expect(result.errors).toEqual([]);
  });

  it('skips blank lines', () => {
    const result = parseCidrLines('10.0.0.0/8\n\n172.16.0.0/12\n');
    expect(result.valid).toEqual(['10.0.0.0/8', '172.16.0.0/12']);
    expect(result.errors).toEqual([]);
  });

  it('reports errors with line numbers', () => {
    const result = parseCidrLines('10.0.0.0/8\nnot-a-cidr\n192.168.1.0/24');
    expect(result.valid).toEqual(['10.0.0.0/8', '192.168.1.0/24']);
    expect(result.errors).toEqual([{ line: 2, value: 'not-a-cidr' }]);
  });

  it('rejects more than 20 entries', () => {
    const lines = Array.from({ length: 21 }, (_, i) => `10.0.${i}.0/24`).join('\n');
    const result = parseCidrLines(lines);
    expect(result.errors.length).toBeGreaterThan(0);
  });

  it('returns empty for empty string', () => {
    const result = parseCidrLines('');
    expect(result.valid).toEqual([]);
    expect(result.errors).toEqual([]);
  });
});
