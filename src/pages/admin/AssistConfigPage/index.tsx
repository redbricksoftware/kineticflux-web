import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AssistProviderENUM } from '@kineticflux/shared-dto/enums/assistProvider.enum';
import {
  useAssistModels,
  useOllamaModels,
  usePlatformAssistConfig,
  useUpdatePlatformAssistConfig,
} from '@/api/assistConfig';
import { useAlertStore } from '@/stores/alertStore';
import { PageHeader } from '@/components/common/PageHeader';
import { formatPricePerMTok } from '@/i18n/formatters';

export function AssistConfigPage() {
  const { t } = useTranslation('admin');
  const cfg = usePlatformAssistConfig();
  const models = useAssistModels();
  const update = useUpdatePlatformAssistConfig();
  const push = useAlertStore((s) => s.push);

  const [provider, setProvider] = useState<AssistProviderENUM | ''>('');
  const [modelId, setModelId] = useState<string>('');
  const [apiKey, setApiKey] = useState<string>('');
  const [baseUrl, setBaseUrl] = useState<string>('http://localhost:11434');
  const [rotating, setRotating] = useState(false);

  const isOllama = provider === AssistProviderENUM.OLLAMA;
  const ollamaModels = useOllamaModels(baseUrl, isOllama);

  // Sync the editable fields from the loaded config (adjust during render, not
  // an effect): re-syncs whenever cfg.data is a new reference and converges
  // once syncedCfg === cfg.data.
  const [syncedCfg, setSyncedCfg] = useState<typeof cfg.data>(undefined);
  if (cfg.data && cfg.data !== syncedCfg) {
    setSyncedCfg(cfg.data);
    setProvider(cfg.data.provider ?? AssistProviderENUM.ANTHROPIC);
    setModelId(cfg.data.modelId ?? '');
    setBaseUrl(cfg.data.baseUrl ?? 'http://localhost:11434');
  }

  if (cfg.isLoading || models.isLoading) return <div className="p-6 text-sm text-muted-fg">{t('assist.loading')}</div>;
  if (cfg.isError) return <div className="p-6 text-sm text-destructive">{t('assist.failedToLoad')}</div>;

  const hasKey = Boolean(cfg.data?.hasApiKey);
  const dirty =
    provider !== (cfg.data?.provider ?? AssistProviderENUM.ANTHROPIC) ||
    modelId !== (cfg.data?.modelId ?? '') ||
    apiKey.length > 0 ||
    (isOllama && baseUrl !== (cfg.data?.baseUrl ?? 'http://localhost:11434'));

  return (
    <div className="flex flex-col gap-6 p-6">
      <PageHeader
        title={t('assist.title')}
        subtitle={t('assist.subtitle')}
      />

      <form
        onSubmit={async (e) => {
          e.preventDefault();
          try {
            await update.mutateAsync({
              provider: provider || undefined,
              modelId: modelId || undefined,
              apiKey: (!isOllama && apiKey) ? apiKey : undefined,
              baseUrl: isOllama ? baseUrl : undefined,
            });
            setApiKey('');
            setRotating(false);
            push({ variant: 'success', title: t('assist.updated') });
          } catch {
            push({ variant: 'error', title: t('assist.failedToUpdate') });
          }
        }}
        className="max-w-2xl space-y-4"
      >
        <label className="block">
          <span className="text-sm font-medium text-fg">{t('assist.providerLabel')}</span>
          <select
            data-testid="provider-select"
            className="mt-1 w-full rounded border border-border bg-bg px-2 py-1.5 text-sm text-fg"
            value={provider}
            onChange={(e) => {
              setProvider(e.target.value as AssistProviderENUM);
              setModelId('');
              setApiKey('');
              setRotating(false);
            }}
          >
            {/* eslint-disable-next-line i18next/no-literal-string */}
            <option value={AssistProviderENUM.ANTHROPIC}>Anthropic</option>
            <option value={AssistProviderENUM.OLLAMA}>{t('assist.providerOllamaLocal')}</option>
          </select>
        </label>

        {isOllama && (
          <label className="block">
            <span className="text-sm font-medium text-fg">{t('assist.ollamaBaseUrlLabel')}</span>
            <input
              type="text"
              data-testid="baseurl-input"
              className="mt-1 w-full rounded border border-border bg-bg px-2 py-1.5 text-sm text-fg"
              value={baseUrl}
              onChange={(e) => { setBaseUrl(e.target.value); setModelId(''); }}
              placeholder="http://localhost:11434"
            />
          </label>
        )}

        <label className="block">
          <span className="text-sm font-medium text-fg">{t('assist.modelLabel')}</span>
          {isOllama ? (
            <select
              data-testid="model-select"
              className="mt-1 w-full rounded border border-border bg-bg px-2 py-1.5 text-sm text-fg"
              value={modelId}
              onChange={(e) => setModelId(e.target.value)}
            >
              <option value="">
                {ollamaModels.isLoading
                  ? t('assist.ollamaLoading')
                  : !ollamaModels.data?.length
                    ? t('assist.ollamaUnavailable')
                    : t('assist.pickModel')}
              </option>
              {ollamaModels.data?.map((m) => (
                <option key={m} value={m}>{m}</option>
              ))}
            </select>
          ) : (
            <select
              data-testid="model-select"
              className="mt-1 w-full rounded border border-border bg-bg px-2 py-1.5 text-sm text-fg"
              value={modelId}
              onChange={(e) => setModelId(e.target.value)}
            >
              <option value="">{t('assist.pickModel')}</option>
              {models.data?.map((m) => (
                <option key={m.id} value={m.id}>
                  {t('assist.modelOption', {
                    label: m.label,
                    inPrice: formatPricePerMTok(m.inputPricePerMTok),
                    outPrice: formatPricePerMTok(m.outputPricePerMTok),
                  })}
                </option>
              ))}
            </select>
          )}
        </label>

        {!isOllama && (
          <div className="block">
            <span className="text-sm font-medium text-fg">{t('assist.apiKeyLabel')}</span>
            {hasKey && !rotating ? (
              <div className="mt-1 flex items-center gap-2">
                <input
                  className="flex-1 rounded border border-border bg-bg px-2 py-1.5 text-sm text-muted-fg"
                  value="••••••••••"
                  readOnly
                  aria-label={t('assist.apiKeyMaskedAriaLabel')}
                />
                <button
                  type="button"
                  onClick={() => setRotating(true)}
                  className="text-sm underline text-fg hover:text-muted-fg"
                >
                  {t('assist.rotateKey')}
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
                placeholder={hasKey ? t('assist.apiKeyNewPlaceholder') : 'sk-ant-...'}
                aria-label={t('assist.apiKeyAriaLabel')}
              />
            )}
          </div>
        )}

        <button
          type="submit"
          disabled={!dirty || update.isPending}
          className="rounded-md bg-zinc-900 px-4 py-2 text-sm text-white disabled:opacity-50"
        >
          {update.isPending ? t('assist.saving') : t('common:actions.save')}
        </button>
      </form>
    </div>
  );
}
