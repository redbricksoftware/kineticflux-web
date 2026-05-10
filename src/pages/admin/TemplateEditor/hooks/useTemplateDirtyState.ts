import { useMemo } from 'react';

export interface TemplateEditableState {
  name: string;
  description: string | null;
  icon: string | null;
  gradient: string | null;
  categoryIds: string[];
  nodes: unknown[];
  edges: unknown[];
}

export function useTemplateDirtyState(
  loaded: TemplateEditableState,
  current: TemplateEditableState,
): boolean {
  return useMemo(() => JSON.stringify(loaded) !== JSON.stringify(current), [loaded, current]);
}
