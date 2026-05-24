import type { DataMapperConfigDTO } from '@kineticflux/shared-dto/dist/components/data-mapper/data-mapper-config.dto';
import type { AiConfigDTO } from '@kineticflux/shared-dto/dist/components/data-mapper/ai-config.dto';

export const DEFAULT_AI_CONFIG: AiConfigDTO = {
  prompt: '',
  bindings: 'wholePayload',
  model: 'claude-sonnet-4-6',
  temperature: 0.2,
};

export const EMPTY_DATA_MAPPER_CONFIG: DataMapperConfigDTO = {
  mode: 'manual',
  source: { kind: 'sample', data: null, inferred: { kind: 'object', optional: false, fields: {} } },
  target: { kind: 'manual', inferred: { kind: 'object', optional: false, fields: {} } },
  mappings: [],
  dynamicFields: [],
  outputMode: 'single',
  errorMode: 'fail',
  cacheMode: 'always',
};
