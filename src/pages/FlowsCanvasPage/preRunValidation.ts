import { javascriptLanguage } from '@codemirror/lang-javascript';
import type { ComponentManifestDTO, InputDefinitionDTO } from '@kineticflux/shared-dto/components/component.dto';
import type { DataMapperConfigDTO } from '@kineticflux/shared-dto/components/data-mapper/data-mapper-config.dto';
import { InputTypeENUM } from '@kineticflux/shared-dto/enums/index';
import { holdsHiddenValue } from '@/lib/hiddenBySvc';
import { stepNames } from '@/lib/stepNames';
import { withModelSource } from '@/lib/tierBadge';
import { isInputActive, wiredInputsOf, withDefaults } from './canvasHelpers';

const WRAP_PREFIX = 'function _fn(value, $source) {\n';

/**
 * True for editable string inputs that hold a full HTTP(S) URL.
 * Excludes read-only generated URLs and Salesforce's relative `nextRecordsUrl`.
 */
export function isUrlInput(input: InputDefinitionDTO): boolean {
  if (input.type !== InputTypeENUM.STRING) return false;
  if ('readOnly' in input && input.readOnly) return false;
  if (input.name === 'nextRecordsUrl') return false;
  return input.name === 'url' || /Url$/.test(input.name);
}

/**
 * Returns the trimmed invalid URL string when a URL field cannot be a valid
 * http:// or https:// address. Skips empty values, `{{…}}` templates, and
 * hidden-credential sentinels.
 */
export function invalidUrlOf(input: InputDefinitionDTO, value: unknown): string | undefined {
  if (!isUrlInput(input) || typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  if (!trimmed || trimmed.includes('{{') || holdsHiddenValue(value)) return undefined;
  try {
    const parsed = new URL(trimmed);
    if ((parsed.protocol === 'http:' || parsed.protocol === 'https:') && parsed.hostname.length > 0) {
      return undefined;
    }
  } catch {
    // Fall through and report invalid URL below.
  }
  return trimmed;
}

export interface JsSyntaxError {
  line: number;
}

function hasClosedQuote(raw: string): boolean {
  if (raw.length < 2) return false;
  const quote = raw[0];
  if (raw[raw.length - 1] !== quote) return false;
  let backslashes = 0;
  for (let i = raw.length - 2; i >= 1 && raw[i] === '\\'; i -= 1) {
    backslashes += 1;
  }
  return backslashes % 2 === 0;
}

/**
 * Syntax-only check using the Lezer JavaScript parser already bundled with
 * CodeMirror. Never evaluates or executes user code.
 */
export function jsSyntaxErrorOf(code: string): JsSyntaxError | undefined {
  if (code.trim().length === 0) return undefined;
  const wrapped = `${WRAP_PREFIX}${code}\n}`;
  const tree = javascriptLanguage.parser.parse(wrapped);
  let earliestOffset: number | null = null;
  const cursor = tree.cursor();
  do {
    if (cursor.type.isError) {
      earliestOffset = earliestOffset === null ? cursor.from : Math.min(earliestOffset, cursor.from);
    } else if (cursor.name === 'String') {
      const raw = wrapped.slice(cursor.from, cursor.to);
      if (!hasClosedQuote(raw)) {
        earliestOffset = earliestOffset === null ? cursor.from : Math.min(earliestOffset, cursor.from);
      }
    }
  } while (cursor.next());

  if (earliestOffset === null) return undefined;

  const codeOffset = Math.max(0, Math.min(code.length, earliestOffset - WRAP_PREFIX.length));
  let line = 1;
  for (let i = 0; i < codeOffset; i += 1) {
    if (code[i] === '\n') line += 1;
  }
  let totalLines = 1;
  for (let i = 0; i < code.length; i += 1) {
    if (code[i] === '\n') totalLines += 1;
  }
  return { line: Math.min(line, totalLines) };
}

export interface StepPreflightWarning {
  nodeId: string;
  stepName: string;
  invalidUrls: string[];
  invalidJsTargets: string[];
}

export function collectFlowPreflightWarnings(
  nodes: ReadonlyArray<{ id: string; data?: Record<string, unknown> }>,
  edges: ReadonlyArray<{ source: string; target: string; targetHandle?: string | null }>,
  manifests: ReadonlyArray<ComponentManifestDTO>,
): StepPreflightWarning[] {
  const manifestById = new Map(manifests.map((m) => [m.componentId, m]));
  const nameOf = stepNames(nodes, manifests);
  const warnings: StepPreflightWarning[] = [];

  for (const node of nodes) {
    const data = (node.data ?? {}) as Record<string, unknown>;
    const componentId = typeof data.componentId === 'string' ? data.componentId : '';
    const manifest = manifestById.get(componentId);
    if (!manifest || !Array.isArray(manifest.inputs)) continue;

    const wired = wiredInputsOf(node.id, edges);
    const effectiveData = withDefaults(manifest.inputs, withModelSource(manifest.name, data));
    const invalidUrls: string[] = [];
    const invalidJsTargets: string[] = [];

    for (const input of manifest.inputs) {
      if (!isInputActive(input, effectiveData, manifest.inputs, wired)) continue;

      if (!wired.has(input.name) && invalidUrlOf(input, data[input.name])) {
        const label = input.displayName ?? input.name;
        if (!invalidUrls.includes(label)) invalidUrls.push(label);
      }

      if (input.type === InputTypeENUM.DATA_MAPPER_CONFIG) {
        const config = data[input.name] as DataMapperConfigDTO | undefined;
        for (const mapping of config?.mappings ?? []) {
          const hasBadJs = (mapping.transforms ?? []).some(
            (step) => step.kind === 'js' && Boolean(jsSyntaxErrorOf(step.source)),
          );
          if (hasBadJs) {
            const target = mapping.targetPath || mapping.sourcePath;
            if (!invalidJsTargets.includes(target)) invalidJsTargets.push(target);
          }
        }
        for (const field of config?.dynamicFields ?? []) {
          if (field.kind === 'js' && jsSyntaxErrorOf(field.js?.source ?? '')) {
            const target = field.name || '…';
            if (!invalidJsTargets.includes(target)) invalidJsTargets.push(target);
          }
        }
      }
    }

    if (invalidUrls.length > 0 || invalidJsTargets.length > 0) {
      warnings.push({
        nodeId: node.id,
        stepName: nameOf(node.id),
        invalidUrls,
        invalidJsTargets,
      });
    }
  }

  return warnings;
}
