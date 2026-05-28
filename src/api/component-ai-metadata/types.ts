export type { ComponentAIMetadataRowDTO } from '@kineticflux/shared-dto/component-ai-metadata/component-ai-metadata.dto';
export type { UpsertComponentAIMetadataDTO } from '@kineticflux/shared-dto/component-ai-metadata/upsert-component-ai-metadata.dto';
export { ComponentAIMetadataSourceENUM } from '@kineticflux/shared-dto/enums/index';

export interface UpsertPayload {
  aiSummary?: string | null;
  aiSystemPromptNotes?: string | null;
}
