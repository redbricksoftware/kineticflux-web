import type { AgentResponseDto } from '@/api/agents';

export type ConnectionStatus = 'connected' | 'disconnected' | 'pending' | 'revoked';

export function getConnectionStatus(agent: AgentResponseDto): ConnectionStatus {
  if (agent.status === 'PENDING_REGISTRATION') return 'pending';
  if (agent.status === 'REVOKED') return 'revoked';

  const connected = agent.lastConnectedAt ? new Date(agent.lastConnectedAt).getTime() : 0;
  const disconnected = agent.lastDisconnectedAt
    ? new Date(agent.lastDisconnectedAt).getTime()
    : 0;

  if (connected > 0 && connected >= disconnected) return 'connected';
  return 'disconnected';
}

export function formatRelativeTime(iso: string | null | undefined): string {
  if (!iso) return '';
  const diffMs = Date.now() - new Date(iso).getTime();
  if (diffMs < 0) return '';
  const seconds = Math.floor(diffMs / 1000);
  if (seconds < 60) return `${seconds}s ago`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

const STATUS_ORDER: Record<string, number> = {
  ACTIVE: 0,
  PENDING_REGISTRATION: 1,
  REVOKED: 2,
};

export function sortAgents(agents: AgentResponseDto[]): AgentResponseDto[] {
  return [...agents].sort((a, b) => {
    const orderA = STATUS_ORDER[a.status] ?? 9;
    const orderB = STATUS_ORDER[b.status] ?? 9;
    if (orderA !== orderB) return orderA - orderB;
    return new Date(b.createdDate).getTime() - new Date(a.createdDate).getTime();
  });
}

const CIDR_V4 = /^(\d{1,3}\.){3}\d{1,3}\/\d{1,2}$/;
const CIDR_V6 = /^[0-9a-fA-F:]+\/\d{1,3}$/;

export function parseCidrLines(text: string): {
  valid: string[];
  errors: Array<{ line: number; value: string }>;
} {
  if (!text.trim()) return { valid: [], errors: [] };

  const rawLines = text.split('\n');
  const entries: Array<{ line: number; value: string }> = [];
  for (let i = 0; i < rawLines.length; i++) {
    const trimmed = (rawLines[i] ?? '').trim();
    if (trimmed) entries.push({ line: i + 1, value: trimmed });
  }

  if (entries.length > 20) {
    return {
      valid: [],
      errors: [{ line: 21, value: `Too many entries (${entries.length}/20 max)` }],
    };
  }

  const valid: string[] = [];
  const errors: Array<{ line: number; value: string }> = [];

  for (const entry of entries) {
    if (CIDR_V4.test(entry.value) || CIDR_V6.test(entry.value)) {
      valid.push(entry.value);
    } else {
      errors.push(entry);
    }
  }

  return { valid, errors };
}
