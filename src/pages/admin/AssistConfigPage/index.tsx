import { useEffect, useState } from 'react';
import { AssistProviderENUM } from '@kineticflux/shared-dto/dist/shared/enums/assistProvider.enum';
import {
  useAssistModels,
  usePlatformAssistConfig,
  useUpdatePlatformAssistConfig,
} from '@/api/assistConfig';
import { useAlertStore } from '@/stores/alertStore';
import { PageHeader } from '@/components/common/PageHeader';

export function AssistConfigPage() {
  const cfg = usePlatformAssistConfig();
  const models = useAssistModels();
  const update = useUpdatePlatformAssistConfig();
  const push = useAlertStore((s) => s.push);

  const [provider, setProvider] = useState<AssistProviderENUM | ''>('');
  const [modelId, setModelId] = useState<string>('');
  const [apiKey, setApiKey] = useState<string>('');
  const [rotating, setRotating] = useState(false);

  useEffect(() => {
    if (cfg.data) {
      setProvider(cfg.data.provider ?? AssistProviderENUM.ANTHROPIC);
      setModelId(cfg.data.modelId ?? '');
    }
  }, [cfg.data]);

  if (cfg.isLoading || models.isLoading) return <div className="p-6 text-sm text-muted-fg">Loading...</div>;

  if (cfg.isError) return <div className="p-6 text-sm text-destructive">Failed to load Assist configuration.</div>;

  const hasKey = Boolean(cfg.data?.hasApiKey);
  const dirty =
    provider !== (cfg.data?.provider ?? AssistProviderENUM.ANTHROPIC) ||
    modelId !== (cfg.data?.modelId ?? '') ||
    apiKey.length > 0;

  return (
    <div className="flex flex-col gap-6 p-6">
      <PageHeader
        title="Assist Configuration"
        subtitle="Configure the platform-wide LLM provider, model, and API key used by Assist for organizations on the platform key."
      />

      <form
        onSubmit={async (e) => {
          e.preventDefault();
          try {
            await update.mutateAsync({
              provider: provider || undefined,
              modelId: modelId || undefined,
              apiKey: apiKey || undefined,
            });
            setApiKey('');
            setRotating(false);
            push({ variant: 'success', title: 'Platform Assist config updated' });
          } catch {
            push({ variant: 'error', title: 'Failed to update Assist config' });
          }
        }}
        className="max-w-2xl space-y-4"
      >
        <label className="block">
          <span className="text-sm font-medium text-fg">Provider</span>
          <select
            data-testid="provider-select"
            className="mt-1 w-full rounded border border-border bg-bg px-2 py-1.5 text-sm text-fg"
            value={provider}
            onChange={(e) => setProvider(e.target.value as AssistProviderENUM)}
          >
            <option value={AssistProviderENUM.ANTHROPIC}>Anthropic</option>
          </select>
        </label>

        <label className="block">
          <span className="text-sm font-medium text-fg">Model</span>
          <select
            data-testid="model-select"
            className="mt-1 w-full rounded border border-border bg-bg px-2 py-1.5 text-sm text-fg"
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
        </label>

        <div className="block">
          <span className="text-sm font-medium text-fg">API key</span>
          {hasKey && !rotating ? (
            <div className="mt-1 flex items-center gap-2">
              <input
                className="flex-1 rounded border border-border bg-bg px-2 py-1.5 text-sm text-muted-fg"
                value="••••••••••"
                readOnly
                aria-label="Current API key (masked)"
              />
              <button
                type="button"
                onClick={() => setRotating(true)}
                className="text-sm underline text-fg hover:text-muted-fg"
              >
                Rotate key
              </button>
            </div>
          ) : (
            <input
              type="password"
              autoComplete="off"
              data-testid="apikey-input"
              className="mt-1 w-full rounded border border-border bg-bg px-2 py-1.5 text-sm text-fg"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder={hasKey ? 'New API key' : 'sk-ant-...'}
              aria-label="API key"
            />
          )}
        </div>

        <button
          type="submit"
          disabled={!dirty || update.isPending}
          className="rounded-md bg-zinc-900 px-4 py-2 text-sm text-white disabled:opacity-50"
        >
          {update.isPending ? 'Saving...' : 'Save'}
        </button>
      </form>
    </div>
  );
}
