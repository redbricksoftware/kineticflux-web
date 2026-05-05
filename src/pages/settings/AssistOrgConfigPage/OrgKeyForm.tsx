import { useEffect, useState } from 'react';
import { useParams } from 'react-router';
import { AssistProviderENUM } from '@kineticflux/shared-dto/dist/shared/enums/assistProvider.enum';
import type {
  AssistOrgConfigViewDTO,
  UpdateAssistOrgConfigDTO,
} from '@kineticflux/shared-dto/dist/assist/assistOrgConfig.entity';
import { useAssistModels, useOrgOllamaModels } from '@/api/assistConfig';

interface Props {
  initial: AssistOrgConfigViewDTO;
  onSubmit: (body: UpdateAssistOrgConfigDTO) => Promise<void>;
}

export function OrgKeyForm({ initial, onSubmit }: Props) {
  const { orgId = '' } = useParams<{ orgId: string }>();
  const models = useAssistModels();
  const [provider, setProvider] = useState<AssistProviderENUM>(
    (initial.provider as AssistProviderENUM) ?? AssistProviderENUM.ANTHROPIC,
  );
  const [modelId, setModelId] = useState<string>(initial.modelId ?? '');
  const [apiKey, setApiKey] = useState<string>('');
  const [baseUrl, setBaseUrl] = useState<string>(initial.baseUrl ?? 'http://localhost:11434');
  const [rotating, setRotating] = useState(false);

  const isOllama = provider === AssistProviderENUM.OLLAMA;
  const ollamaModels = useOrgOllamaModels(orgId, baseUrl, isOllama);

  useEffect(() => {
    setProvider((initial.provider as AssistProviderENUM) ?? AssistProviderENUM.ANTHROPIC);
    setModelId(initial.modelId ?? '');
    setBaseUrl(initial.baseUrl ?? 'http://localhost:11434');
  }, [initial]);

  const dirty =
    provider !== ((initial.provider as AssistProviderENUM) ?? AssistProviderENUM.ANTHROPIC) ||
    modelId !== (initial.modelId ?? '') ||
    apiKey.length > 0 ||
    (isOllama && baseUrl !== (initial.baseUrl ?? 'http://localhost:11434'));

  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        await onSubmit({
          provider,
          modelId,
          apiKey: (!isOllama && apiKey) ? apiKey : undefined,
          baseUrl: isOllama ? baseUrl : undefined,
        });
        setApiKey('');
        setRotating(false);
      }}
      className="space-y-4"
    >
      {!initial.hasApiKey && !isOllama && (
        <div className="rounded-md bg-amber-50 border border-amber-200 text-amber-900 px-3 py-2 text-sm">
          Assist is enabled with your own key, but you haven't set a key yet — Assist will not work
          until you do.
        </div>
      )}

      <label className="block">
        <span className="text-sm font-medium">Provider</span>
        <select
          data-testid="provider-select"
          className="mt-1 w-full border rounded px-2 py-1.5"
          value={provider}
          onChange={(e) => {
            setProvider(e.target.value as AssistProviderENUM);
            setModelId('');
          }}
        >
          <option value={AssistProviderENUM.ANTHROPIC}>Anthropic</option>
          <option value={AssistProviderENUM.OLLAMA}>Ollama (local)</option>
        </select>
      </label>

      {isOllama && (
        <label className="block">
          <span className="text-sm font-medium">Ollama base URL</span>
          <input
            type="text"
            data-testid="baseurl-input"
            className="mt-1 w-full border rounded px-2 py-1.5"
            value={baseUrl}
            onChange={(e) => { setBaseUrl(e.target.value); setModelId(''); }}
            placeholder="http://localhost:11434"
          />
        </label>
      )}

      <label className="block">
        <span className="text-sm font-medium">Model</span>
        {isOllama ? (
          <select
            data-testid="model-select"
            className="mt-1 w-full border rounded px-2 py-1.5"
            value={modelId}
            onChange={(e) => setModelId(e.target.value)}
          >
            <option value="">
              {ollamaModels.isLoading ? '— loading…' : (!ollamaModels.data || ollamaModels.data.length === 0) ? '— Ollama unavailable —' : '— pick a model —'}
            </option>
            {ollamaModels.data?.map((m) => (
              <option key={m} value={m}>{m}</option>
            ))}
          </select>
        ) : (
          <select
            data-testid="model-select"
            className="mt-1 w-full border rounded px-2 py-1.5"
            value={modelId}
            onChange={(e) => setModelId(e.target.value)}
          >
            <option value="">— pick a model —</option>
            {models.data?.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label} (${m.inputPricePerMTok} in / ${m.outputPricePerMTok} out per MTok)
              </option>
            ))}
          </select>
        )}
      </label>

      {!isOllama && (
        <label className="block">
          <span className="text-sm font-medium">API key</span>
          {initial.hasApiKey && !rotating ? (
            <div className="mt-1 flex items-center gap-2">
              <input
                className="flex-1 border rounded px-2 py-1.5"
                value="••••••••••"
                readOnly
                aria-label="Current API key (masked)"
              />
              <button
                type="button"
                onClick={() => setRotating(true)}
                className="text-sm underline"
              >
                Rotate key
              </button>
            </div>
          ) : (
            <input
              type="password"
              autoComplete="off"
              data-testid="apikey-input"
              className="mt-1 w-full border rounded px-2 py-1.5"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder={initial.hasApiKey ? 'New API key' : 'sk-ant-…'}
            />
          )}
        </label>
      )}

      <button
        type="submit"
        disabled={!dirty}
        className="rounded-md bg-zinc-900 text-white px-4 py-2 disabled:opacity-50"
      >
        Save
      </button>
    </form>
  );
}
