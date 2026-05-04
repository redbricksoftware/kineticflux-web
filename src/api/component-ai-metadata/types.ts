export type { ComponentAIMetadataRowDTO } from '@kineticflux/shared-dto/dist/component-ai-metadata/component-ai-metadata.dto';
export type { UpsertComponentAIMetadataDTO } from '@kineticflux/shared-dto/dist/component-ai-metadata/upsert-component-ai-metadata.dto';
export { ComponentAIMetadataSourceENUM } from '@kineticflux/shared-dto/dist/shared/enums';

export interface UpsertPayload {
  aiSummary?: string | null;
  aiSystemPromptNotes?: string | null;
}
