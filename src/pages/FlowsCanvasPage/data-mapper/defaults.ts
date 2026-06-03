import type { DataMapperConfigDTO } from '@kineticflux/shared-dto/components/data-mapper/data-mapper-config.dto';
import type { AiConfigDTO } from '@kineticflux/shared-dto/components/data-mapper/ai-config.dto';

export const DEFAULT_AI_CONFIG: AiConfigDTO = {
  prompt: '',
  bindings: 'wholePayload',
  model: 'claude-sonnet-4-6',
  temperature: 0.2,
};

// R3 finding #21: freeze the exported default so no consumer can accidentally
// mutate the shared singleton (e.g. pushing into `mappings`, setting a field).
// Consumers that need a mutable copy must spread: { ...EMPTY_DATA_MAPPER_CONFIG }.
// Cast via unknown is needed because Object.freeze makes arrays readonly, but
// DataMapperConfigDTO uses mutable array types (FieldMappingDTO[] etc.).
export const EMPTY_DATA_MAPPER_CONFIG = Object.freeze({
  mode: 'manual' as const,
  source: Object.freeze({ kind: 'sample' as const, data: null, inferred: Object.freeze({ kind: 'object' as const, optional: false, fields: {} }) }),
  target: Object.freeze({ kind: 'manual' as const, inferred: Object.freeze({ kind: 'object' as const, optional: false, fields: {} }) }),
  mappings: [] as DataMapperConfigDTO['mappings'],
  dynamicFields: [] as DataMapperConfigDTO['dynamicFields'],
  outputMode: 'single' as const,
  errorMode: 'fail' as const,
  cacheMode: 'always' as const,
}) satisfies DataMapperConfigDTO;
