/**
 * Max length of a single Assist chat message's `text` field.
 *
 * Mirrors the server contract `StartAssistMessageDTO.text` `@MaxLength(8000)` in
 * shared-dto (body of `POST /organizations/:orgId/flows/:flowId/assist/messages`).
 * svc rejects over-length text with a 400 that the SSE layer would otherwise
 * surface as an opaque `stream_fatal: SSE rejected: 400`, so the client blocks it
 * up front with a clear message instead. Keep this in sync with the DTO.
 */
export const ASSIST_MESSAGE_MAX_TEXT_LENGTH = 8000;
