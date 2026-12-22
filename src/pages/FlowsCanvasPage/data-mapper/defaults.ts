import type { AiConfigDTO } from '@kineticflux/shared-dto/components/data-mapper/ai-config.dto';
// Runtime import (dependency-free module — no NestJS/TypeORM transitive load, so
// browser-safe despite the /components/ subpath). Single source of truth for the
// empty-config shape, shared with svc's Assist add_node seeding.
import { createDefaultDataMapperConfig } from '@kineticflux/shared-dto/components/data-mapper/data-mapper-defaults';

/** Same default as the Language Model step, whose model an AI mapping has to match. */
export const DEFAULT_LLM_MODEL = 'claude-sonnet-5-6';

// No temperature: current Claude and GPT models do not accept one.
export const DEFAULT_AI_CONFIG: AiConfigDTO = {
  prompt: '',
  bindings: 'wholePayload',
  model: DEFAULT_LLM_MODEL,
};

// Recursively freeze every level so no consumer can accidentally mutate the
// shared default singleton (R3 finding #21 — e.g. pushing into `mappings`,
// setting a field, or deep-mutating `source`/`target`). Consumers that need a
// mutable copy clone first (spread, or JSON round-trip).
function deepFreeze<T>(value: T): T {
  if (value !== null && typeof value === 'object') {
    for (const v of Object.values(value)) deepFreeze(v);
    Object.freeze(value);
  }
  return value;
}

// Shape owned by shared-dto's createDefaultDataMapperConfig (kept in lockstep
// with svc's Assist add_node default); we only freeze it for singleton safety.
export const EMPTY_DATA_MAPPER_CONFIG = deepFreeze(createDefaultDataMapperConfig());

/** The temperature typed into a number field; a blank field leaves the model's own default. */
export function withTemperature<T extends { temperature?: number }>(config: T, input: string): T {
  const next = { ...config };
  const value = parseFloat(input);
  if (Number.isNaN(value)) delete next.temperature;
  else next.temperature = value;
  return next;
}
