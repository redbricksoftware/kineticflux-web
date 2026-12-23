import { describe, it, expect } from 'vitest';
import { sortMcpServers, canonicalUrlFor, slugPreview, prmUrlFor, claudeCodeCommandFor } from './mcpServerUtils';
import type { McpServerResponseDTO } from '@/api/mcp-servers';
import { McpServerModeENUM } from '@kineticflux/shared-dto/enums/index';

const makeServer = (overrides: Partial<McpServerResponseDTO> = {}): McpServerResponseDTO => ({
  mcpServerId: 's-1',
  organizationId: 'org-1',
  name: 'test',
  slug: 'test',
  canonicalUrl: 'https://app.kineticflux.com/organizations/org-1/mcp/test',
  description: null,
  mode: McpServerModeENUM.SELECTED,
  syncTimeoutMs: 30000,
  isEnabled: true,
  toolCount: 0,
  createdAt: new Date('2026-01-01T00:00:00Z'),
  updatedAt: new Date('2026-01-01T00:00:00Z'),
  ...overrides,
});

describe('sortMcpServers', () => {
  it('sorts alphabetically by name', () => {
    const servers = [
      makeServer({ mcpServerId: 'c', name: 'Charlie Tools' }),
      makeServer({ mcpServerId: 'a', name: 'Alpha Tools' }),
      makeServer({ mcpServerId: 'b', name: 'Bravo Tools' }),
    ];
    const sorted = sortMcpServers(servers);
    expect(sorted.map((s) => s.mcpServerId)).toEqual(['a', 'b', 'c']);
  });

  it('is case-insensitive', () => {
    const servers = [
      makeServer({ mcpServerId: 'lower', name: 'zebra' }),
      makeServer({ mcpServerId: 'upper', name: 'Apple' }),
    ];
    const sorted = sortMcpServers(servers);
    expect(sorted.map((s) => s.mcpServerId)).toEqual(['upper', 'lower']);
  });

  it('does not mutate the input array', () => {
    const servers = [makeServer({ mcpServerId: 'b', name: 'B' }), makeServer({ mcpServerId: 'a', name: 'A' })];
    const original = [...servers];
    sortMcpServers(servers);
    expect(servers).toEqual(original);
  });

  it('returns empty for an empty list', () => {
    expect(sortMcpServers([])).toEqual([]);
  });
});

describe('canonicalUrlFor', () => {
  it('strips the https:// scheme for compact display', () => {
    const server = makeServer({ canonicalUrl: 'https://app.kineticflux.com/organizations/org-1/mcp/test' });
    expect(canonicalUrlFor(server)).toBe('app.kineticflux.com/organizations/org-1/mcp/test');
  });

  it('strips the http:// scheme for compact display', () => {
    const server = makeServer({ canonicalUrl: 'http://localhost:3000/organizations/org-1/mcp/test' });
    expect(canonicalUrlFor(server)).toBe('localhost:3000/organizations/org-1/mcp/test');
  });
});

describe('slugPreview', () => {
  it('lowercases and hyphenates a normal name', () => {
    expect(slugPreview('Support Tools')).toBe('support-tools');
  });

  it('collapses non-alphanumeric runs to a single hyphen', () => {
    expect(slugPreview('  Weird!!  Name__here  ')).toBe('weird-name-here');
  });

  it('strips leading characters that are not a-z', () => {
    expect(slugPreview('123 Tools')).toBe('tools');
  });

  it('truncates to 64 characters', () => {
    const long = 'a'.repeat(100);
    expect(slugPreview(long).length).toBeLessThanOrEqual(64);
  });

  it('returns empty string for blank input', () => {
    expect(slugPreview('   ')).toBe('');
  });
});

describe('prmUrlFor', () => {
  it('builds the RFC 9728 protected-resource-metadata URL from the canonical URL origin + org/slug', () => {
    const server = makeServer({
      organizationId: 'org-1',
      slug: 'support-tools',
      canonicalUrl: 'https://app.kineticflux.com/organizations/org-1/mcp/support-tools',
    });
    expect(prmUrlFor(server)).toBe(
      'https://app.kineticflux.com/.well-known/oauth-protected-resource/organizations/org-1/mcp/support-tools',
    );
  });

  it('tracks a different origin/org/slug combination', () => {
    const server = makeServer({
      organizationId: 'org-xyz',
      slug: 'ops-bot',
      canonicalUrl: 'http://localhost:3000/organizations/org-xyz/mcp/ops-bot',
    });
    expect(prmUrlFor(server)).toBe(
      'http://localhost:3000/.well-known/oauth-protected-resource/organizations/org-xyz/mcp/ops-bot',
    );
  });
});

describe('claudeCodeCommandFor', () => {
  it('names the server: `claude mcp add --transport http <name> <url>`', () => {
    const server = makeServer({
      slug: 'support-tools',
      canonicalUrl: 'https://app.kineticflux.com/organizations/org-1/mcp/support-tools',
    });
    expect(claudeCodeCommandFor(server)).toBe(
      'claude mcp add --transport http support-tools https://app.kineticflux.com/organizations/org-1/mcp/support-tools',
    );
  });
});
