// All assist DTO types are imported from per-file subpaths to avoid pulling
// the shared-dto root barrel (which transitively loads NestJS into the browser).
export type { AssistConversationDTO } from '@kineticflux/shared-dto/dist/assist/assist-conversation.dto';
export type { AssistMessageDTO } from '@kineticflux/shared-dto/dist/assist/assist-message.dto';
export type {
  AssistMessageBlock,
  AssistFormDescriptor,
  AssistFormField,
  AssistFormSubmissionValues,
  AssistFormSubmissionValue,
} from '@kineticflux/shared-dto/dist/assist/assist-message-block.dto';
export type { AssistStreamEvent } from '@kineticflux/shared-dto/dist/assist/assist-stream-event.dto';
export { AssistMessageRoleENUM } from '@kineticflux/shared-dto/dist/assist/assist-message-role.enum';
export { AssistToolNameENUM } from '@kineticflux/shared-dto/dist/assist/assist-tool-name.enum';
