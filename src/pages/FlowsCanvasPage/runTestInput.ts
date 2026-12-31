const STORAGE_PREFIX = 'kf_test_run_input:';

export function readLastTestRunInput(flowId: string): string | null {
  try {
    return localStorage.getItem(`${STORAGE_PREFIX}${flowId}`);
  } catch {
    return null;
  }
}

export function writeLastTestRunInput(flowId: string, rawJson: string): void {
  try {
    localStorage.setItem(`${STORAGE_PREFIX}${flowId}`, rawJson);
  } catch {
    // Ignore storage quota or private-mode errors.
  }
}

/** Finds the first Data Mapper sample payload in the canvas nodes, if any. */
export function findMapperSampleJson(
  nodes: ReadonlyArray<{ data?: Record<string, unknown> }>,
): string | null {
  for (const node of nodes) {
    const data = node.data;
    if (!data) continue;
    if (data.componentId !== 'core.data-mapper') continue;
    const config = (data.config ?? (data.inputs as Record<string, unknown> | undefined)?.config) as
      | { source?: { kind?: string; data?: unknown } }
      | undefined;
    if (
      config?.source?.kind === 'sample' &&
      config.source.data !== undefined &&
      config.source.data !== null
    ) {
      return JSON.stringify(config.source.data, null, 2);
    }
  }
  return null;
}
