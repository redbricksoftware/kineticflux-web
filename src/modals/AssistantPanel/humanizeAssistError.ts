const FRIENDLY: Record<string, string> = {
  STREAM_ERROR: 'Lost connection while talking to the assistant.',
  dispatch_error: 'The assistant encountered a problem mid-conversation.',
};

/**
 * Returns a user-friendly description for a known assist error code.
 * Unknown codes fall back to a generic "Assistant error: <code>" string.
 * The raw code is still displayed as a secondary debug line by the callers.
 */
export function humanizeAssistError(code: string): string {
  return FRIENDLY[code] ?? `Assistant error: ${code}`;
}
