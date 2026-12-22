import { http, HttpResponse } from 'msw';
import type { AssistModelEntry } from '@/api/assistConfig';
import { authError, requireBearer } from './_auth';

const model = (provider: AssistModelEntry['provider'], id: string, label: string, input: string, output: string): AssistModelEntry => ({
  id,
  label,
  provider,
  inputPricePerMTok: input,
  outputPricePerMTok: output,
});

/** What svc's three `assist-config/.../models` routes return. */
export const ASSIST_MODELS: AssistModelEntry[] = [
  model('ANTHROPIC', 'claude-fable-5-2', 'Claude Fable 5.2', '8.000000', '40.000000'),
  model('ANTHROPIC', 'claude-opus-5-6', 'Claude Opus 5.6', '4.000000', '20.000000'),
  model('ANTHROPIC', 'claude-sonnet-5-6', 'Claude Sonnet 5.6', '2.000000', '10.000000'),
  model('ANTHROPIC', 'claude-haiku-5-5', 'Claude Haiku 5.5', '0.100000', '0.500000'),
  model('OPENAI', 'gpt-6.3-astra', 'GPT-6.3 Astra', '8.000000', '40.000000'),
  model('OPENAI', 'gpt-6.2-sol', 'GPT-6.2 Sol', '2.000000', '10.000000'),
  model('OPENAI', 'gpt-6.1-terra', 'GPT-6.1 Terra', '1.000000', '5.000000'),
  model('OPENAI', 'gpt-6-luna', 'GPT-6 Luna', '0.100000', '0.500000'),
];

const listModels = ({ request }: { request: Request }) => {
  const auth = requireBearer(request);
  return auth.ok ? HttpResponse.json(ASSIST_MODELS) : authError(auth);
};

// Default: every org runs on the platform key (matches svc's behavior for orgs
// that never touched Assist). Per-scenario tests override with server.use(...).
export const assistConfigHandlers = [
  http.get('/admin/assist-config/models', listModels),
  http.get('/organizations/:orgId/assist-config/models', listModels),
  http.get('/organizations/:orgId/assist-config/me/models', listModels),
  http.get('/organizations/:orgId/assist-config/me/availability', ({ request }) => {
    const auth = requireBearer(request);
    const available = { available: true, reason: null };
    return auth.ok ? HttpResponse.json({ mine: available, org: available }) : authError(auth);
  }),
  http.get('/organizations/:orgId/assist-config', ({ request }) => {
    const auth = requireBearer(request);
    if (!auth.ok) return authError(auth);
    return HttpResponse.json({
      mode: 'PLATFORM_KEY',
      provider: null,
      modelId: null,
      hasApiKey: false,
      updatedAt: null,
    });
  }),
];
