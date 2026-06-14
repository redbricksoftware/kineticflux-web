// Result types and type guards for org-assist tool-result cards.
// Kept in a separate file so card component files export components only
// (required by react-refresh/only-export-components ESLint rule).

export interface ListFlowsResult {
  flows: Array<{ flowId: string; name: string; isActive?: boolean }>;
  nextCursor: string | null;
}

export function isListFlowsResult(v: unknown): v is ListFlowsResult {
  if (v === null || typeof v !== 'object') return false;
  const obj = v as Record<string, unknown>;
  if (!Array.isArray(obj['flows'])) return false;
  for (const item of obj['flows'] as unknown[]) {
    if (item === null || typeof item !== 'object') return false;
    const f = item as Record<string, unknown>;
    if (typeof f['flowId'] !== 'string' || typeof f['name'] !== 'string') return false;
  }
  return true;
}

export interface RunResult {
  flowRunId: string;
  flowId: string;
  status: string;
  enqueuedAt: string | null;
  finishedAt: string | null;
}

export type ListRunsResult = RunResult[];

export function isListRunsResult(v: unknown): v is ListRunsResult {
  if (!Array.isArray(v)) return false;
  for (const item of v) {
    if (item === null || typeof item !== 'object') return false;
    const r = item as Record<string, unknown>;
    if (
      typeof r['flowRunId'] !== 'string' ||
      typeof r['flowId'] !== 'string' ||
      typeof r['status'] !== 'string'
    ) {
      return false;
    }
  }
  return true;
}

export interface StartFlowBuildResult {
  flowId: string;
  name: string;
  seedPrompt: string;
}

export function isStartFlowBuildResult(v: unknown): v is StartFlowBuildResult {
  if (v === null || typeof v !== 'object') return false;
  const obj = v as Record<string, unknown>;
  return (
    typeof obj['flowId'] === 'string' &&
    typeof obj['name'] === 'string' &&
    typeof obj['seedPrompt'] === 'string'
  );
}
