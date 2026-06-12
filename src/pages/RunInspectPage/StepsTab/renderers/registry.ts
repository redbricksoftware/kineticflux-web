import type { ContentBlock } from '@kineticflux/shared-dto/runs/runEvent.dto';
import type { ContentBlockRenderer } from './types';
import { TextDeltaRenderer } from './TextDeltaRenderer';
import { ToolUseRenderer } from './ToolUseRenderer';
import { ToolResultRenderer } from './ToolResultRenderer';
import { ErrorRenderer } from './ErrorRenderer';
import { CustomDispatcher } from './CustomDispatcher';
import { UnknownTypeFallback, UnknownHintFallback } from './UnknownFallback';

// ---------------------------------------------------------------------------
// First-class registry — maps each ContentBlock['type'] to its renderer.
// ---------------------------------------------------------------------------

const FIRST_CLASS: Record<ContentBlock['type'], ContentBlockRenderer> = {
  'text-delta':  TextDeltaRenderer,
  'tool-use':    ToolUseRenderer,
  'tool-result': ToolResultRenderer,
  'error':       ErrorRenderer,
  'custom':      CustomDispatcher,
};

// ---------------------------------------------------------------------------
// Custom-hint registry — populated via side-effect imports in index.ts.
// Spec 7 registers 'memory/retrieval-summary'; Spec 8 registers 'agent-tool/depth-marker'.
// ---------------------------------------------------------------------------

const CUSTOM_BY_HINT = new Map<string, ContentBlockRenderer>();

/**
 * Register a renderer for a custom `rendererHint` value. Called via side-effect
 * imports (see `renderers/index.ts`).
 *
 * web-29-F9: Previously threw on duplicate registration. Vite HMR and test
 * module re-evaluation can re-run side-effect imports, causing a thrown error
 * at import time that blanks the Steps tab. Now warn-and-skip on duplicates
 * so HMR/test reimports are safe. Accidental double-registration during dev is
 * visible in the console without taking down the tab.
 */
export function registerCustomRenderer(hint: string, fn: ContentBlockRenderer): void {
  if (CUSTOM_BY_HINT.has(hint)) {
    // eslint-disable-next-line no-console
    console.warn(`[StepsTab] Duplicate renderer for hint "${hint}" — skipping re-registration.`);
    return;
  }
  CUSTOM_BY_HINT.set(hint, fn);
}

/**
 * Resolve a renderer for a `custom` block's `rendererHint`. Falls back to
 * `UnknownHintFallback` for unknown hints — visible degradation, never silent.
 */
export function resolveCustomRenderer(hint: string): ContentBlockRenderer {
  return CUSTOM_BY_HINT.get(hint) ?? UnknownHintFallback;
}

/**
 * Resolve the renderer for a ContentBlock. Dispatches by `block.type`; for
 * `custom` blocks the `CustomDispatcher` further routes by `rendererHint`.
 */
export function resolveRenderer(block: ContentBlock): ContentBlockRenderer {
  return FIRST_CLASS[block.type] ?? UnknownTypeFallback;
}
