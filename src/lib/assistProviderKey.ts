import { AssistProviderENUM } from '@kineticflux/shared-dto/enums/assistProvider.enum';

export const API_KEY_PLACEHOLDER: Record<AssistProviderENUM, string> = {
  [AssistProviderENUM.ANTHROPIC]: 'sk-ant-…',
  [AssistProviderENUM.OPENAI]: 'sk-…',
  [AssistProviderENUM.OLLAMA]: '',
};

/**
 * Whether the form can still use the saved key. A key belongs to one vendor, so
 * it is no use once another provider is picked (svc refuses such a save).
 */
export function savedKeyFits(
  saved: { provider: AssistProviderENUM | null; hasApiKey: boolean } | undefined,
  provider: AssistProviderENUM | '',
): boolean {
  return Boolean(saved?.hasApiKey) && saved?.provider === provider;
}
