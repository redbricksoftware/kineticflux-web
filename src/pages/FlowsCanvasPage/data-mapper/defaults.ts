import type { AiConfigDTO } from '@kineticflux/shared-dto/components/data-mapper/ai-config.dto';
// Runtime import (dependency-free module — no NestJS/TypeORM transitive load, so
// browser-safe despite the /components/ subpath). Single source of truth for the
// empty-config shape, shared with svc's Assist add_node seeding.
import { createDefaultDataMapperConfig } from '@kineticflux/shared-dto/components/data-mapper/data-mapper-defaults';

export const DEFAULT_AI_CONFIG: AiConfigDTO = {
  prompt: '',
  bindings: 'wholePayload',
  model: 'claude-sonnet-4-6',
  temperature: 0.2,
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
