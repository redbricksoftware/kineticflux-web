import { AssistToolNameENUM } from '../../../api/assist/types';

/** Minimal per-pair shape the summarizer needs; the component maps its pairs to this. */
export interface ToolPairForSummary {
  toolName: string; // an AssistToolNameENUM value
  hasResult: boolean; // a tool-result has arrived for this pair
  isFailed: boolean; // the component's single failure determination (extractToolResultError)
  result: unknown; // the tool-result `result` payload (defined when hasResult && !isFailed)
}

/** Ordered fragment; `key` is the leaf i18n key under `panel.thread.summary.*`. */
export interface SummaryFragment {
  key: string;
  count: number;
  vars?: Record<string, string | number>;
}

// Canonical clause order — reads as a narrative; publish culminates, failures trail.
const CLAUSE_ORDER = [
  'addedNodes',
  'addedConnections',
  'setFields',
  'appliedTemplates',
  'appliedFixes',
  'addedTriggers',
  'ranFlow',
  'reranFlow',
  'cancelledRun',
  'published',
  'failed',
] as const;

type ClauseKey = (typeof CLAUSE_ORDER)[number];

// Tools that map 1:1 to a counted verb clause (one increment per successful call).
const COUNTED_VERB: Partial<Record<AssistToolNameENUM, ClauseKey>> = {
  [AssistToolNameENUM.ADD_NODE]: 'addedNodes',
  [AssistToolNameENUM.ADD_EDGE]: 'addedConnections',
  [AssistToolNameENUM.SET_FIELD_VALUE]: 'setFields',
  [AssistToolNameENUM.APPLY_TEMPLATE]: 'appliedTemplates',
  [AssistToolNameENUM.ADD_TRIGGER]: 'addedTriggers',
  [AssistToolNameENUM.RUN_FLOW]: 'ranFlow',
  [AssistToolNameENUM.RERUN_RUN]: 'reranFlow',
  [AssistToolNameENUM.CANCEL_RUN]: 'cancelledRun',
};

function asFiniteNumber(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

export function summarizeToolGroup(pairs: ToolPairForSummary[]): SummaryFragment[] {
  const counts: Partial<Record<ClauseKey, number>> = {};
  const varsByKey: Partial<Record<ClauseKey, Record<string, string | number>>> = {};
  const bump = (key: ClauseKey, by = 1) => {
    counts[key] = (counts[key] ?? 0) + by;
  };

  for (const p of pairs) {
    // Failed pairs feed ONLY the trailing `failed` clause — never a verb clause.
    if (p.hasResult && p.isFailed) {
      bump('failed');
      continue;
    }
    if (!p.hasResult) continue; // still pending — contributes nothing yet

    const counted = COUNTED_VERB[p.toolName as AssistToolNameENUM];
    if (counted) {
      bump(counted);
      continue;
    }

    if (p.toolName === AssistToolNameENUM.PROPOSE_FLOW_FIX) {
      const applied = asFiniteNumber((p.result as { applied?: unknown } | null)?.applied);
      if (applied && applied > 0) bump('appliedFixes', applied);
      continue;
    }

    if (p.toolName === AssistToolNameENUM.PUBLISH_FLOW) {
      const version = asFiniteNumber((p.result as { versionNumber?: unknown } | null)?.versionNumber);
      counts['published'] = 1;
      // Highest known version wins (spec §4.3.3); never downgrade a known version
      // to the generic clause because a later publish reported no/invalid version.
      const prev = varsByKey['published'];
      const prevVersion = typeof prev?.['version'] === 'number' ? prev['version'] : null;
      if (version !== null && (prevVersion === null || version > prevVersion)) {
        varsByKey['published'] = { version };
      } else if (prev === undefined) {
        varsByKey['published'] = {};
      }
      continue;
    }
    // Any other tool (reads, connector CRUD, request_user_input, …) adds no clause.
  }

  const out: SummaryFragment[] = [];
  for (const key of CLAUSE_ORDER) {
    const count = counts[key];
    if (!count) continue;
    const vars = varsByKey[key];
    out.push({ key: resolveLeafKey(key, vars), count, vars });
  }
  return out;
}

// `published` degrades to `publishedGeneric` when the version is unknown.
function resolveLeafKey(key: ClauseKey, vars: Record<string, string | number> | undefined): string {
  if (key === 'published' && (vars === undefined || vars['version'] === undefined)) {
    return 'publishedGeneric';
  }
  return key;
}
