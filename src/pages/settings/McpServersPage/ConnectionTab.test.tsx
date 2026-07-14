import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { McpServerModeENUM } from '@kineticflux/shared-dto/enums/index';
import { useAlertStore } from '@/stores/alertStore';
import type { McpServerDetailResponseDTO } from '@/api/mcp-servers';
import { ConnectionTab } from './ConnectionTab';
import { prmUrlFor, claudeCodeCommandFor } from './mcpServerUtils';

const makeServer = (overrides: Partial<McpServerDetailResponseDTO> = {}): McpServerDetailResponseDTO => ({
  mcpServerId: 's-1',
  organizationId: 'org-1',
  name: 'Support Tools',
  slug: 'support-tools',
  canonicalUrl: 'https://app.kineticflux.com/organizations/org-1/mcp/support-tools',
  description: null,
  mode: McpServerModeENUM.SELECTED,
  syncTimeoutMs: 30000,
  isEnabled: true,
  toolCount: 0,
  createdAt: new Date('2026-01-01T00:00:00Z'),
  updatedAt: new Date('2026-01-01T00:00:00Z'),
  tools: [],
  ...overrides,
});

beforeEach(() => {
  useAlertStore.setState({ alerts: [] });
});

// prmUrlFor/claudeCodeCommandFor's own unit tests (URL derivation, exact
// command shape) live in mcpServerUtils.test.ts alongside their definition.
// Here they're reused only to build expected values for component-level
// rendering assertions.
describe('ConnectionTab', () => {
  it('renders the canonical URL', () => {
    const server = makeServer();
    render(<ConnectionTab server={server} />);
    expect(screen.getByText(server.canonicalUrl)).toBeInTheDocument();
  });

  it('renders the PRM URL as a debugging aid', () => {
    const server = makeServer();
    render(<ConnectionTab server={server} />);
    expect(screen.getByText(prmUrlFor(server))).toBeInTheDocument();
  });

  it('renders the exact Claude Code CLI command', () => {
    const server = makeServer();
    render(<ConnectionTab server={server} />);
    expect(screen.getByText(claudeCodeCommandFor(server))).toBeInTheDocument();
  });

  it('renders setup steps for all five documented clients', () => {
    render(<ConnectionTab server={makeServer()} />);
    expect(screen.getByText(/claude\.ai \(custom connector\)/i)).toBeInTheDocument();
    expect(screen.getByText('Claude Desktop')).toBeInTheDocument();
    expect(screen.getByText(/chatgpt \(connector\)/i)).toBeInTheDocument();
    expect(screen.getByText('Gemini')).toBeInTheDocument();
    expect(screen.getByText('Claude Code')).toBeInTheDocument();
  });

  it('copies the canonical URL to the clipboard', async () => {
    Object.assign(navigator, { clipboard: { writeText: vi.fn().mockResolvedValue(undefined) } });
    const server = makeServer();
    render(<ConnectionTab server={server} />);

    await userEvent.click(screen.getAllByRole('button', { name: /copy/i })[0]!);

    expect(navigator.clipboard.writeText).toHaveBeenCalledWith(server.canonicalUrl);
  });
});
