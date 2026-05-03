export type {
  ComponentAIMetadataRowDTO,
  UpsertComponentAIMetadataDTO,
} from '@integrationbuilder/shared-dto';
export { ComponentAIMetadataSourceENUM } from '@integrationbuilder/shared-dto';

export interface UpsertPayload {
  aiSummary?: string | null;
  aiSystemPromptNotes?: string | null;
}
