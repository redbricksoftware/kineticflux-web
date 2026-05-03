export type {
  ComponentAIMetadataRowDTO,
  UpsertComponentAIMetadataDTO,
} from '@kineticflux/shared-dto';
export { ComponentAIMetadataSourceENUM } from '@kineticflux/shared-dto';

export interface UpsertPayload {
  aiSummary?: string | null;
  aiSystemPromptNotes?: string | null;
}
