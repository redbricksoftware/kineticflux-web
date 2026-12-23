import { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { refusalReasonOf } from '@/lib/httpError';
import { AssistProviderENUM } from '@kineticflux/shared-dto/enums/assistProvider.enum';
import {
  useAssistModels,
  useOllamaModels,
  usePlatformAssistConfig,
  useUpdatePlatformAssistConfig,
} from '@/api/assistConfig';
import { API_KEY_PLACEHOLDER, savedKeyFits } from '@/lib/assistProviderKey';
import { useAlertStore } from '@/stores/alertStore';
import {
  PageHeader,
  Input,
  Select,
  SaveButton,
  SecondaryButton,
  EditsOf,
  UnsavedForm,
  RefreshFailed,
} from '@/components/ui';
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

  // web-29-F4: debounce the baseUrl before feeding it to useOllamaModels so a
  // keystroke storm does not fire a server-side probe on every character.
  // The definitive SSRF fix (DNS-resolving blocklist in all deployed envs) is
  // SVC-SIDE; this debounce is a web-side amplification guard only.
  // See: svc/src/assist-config/services/assist-config.service.ts listOllamaModels
  const OLLAMA_PROBE_DEBOUNCE_MS = 500;
  const [debouncedBaseUrl, setDebouncedBaseUrl] = useState(baseUrl);
  useEffect(() => {
    const timer = setTimeout(() => setDebouncedBaseUrl(baseUrl), OLLAMA_PROBE_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [baseUrl]);

  const isOllama = provider === AssistProviderENUM.OLLAMA;
  const ollamaModels = useOllamaModels(debouncedBaseUrl, isOllama);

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
  if (!cfg.data) return <div className="p-6 text-sm text-destructive">{t('assist.failedToLoad')}</div>;

  const hasKey = Boolean(cfg.data?.hasApiKey);
  const dirty =
    provider !== (cfg.data?.provider ?? AssistProviderENUM.ANTHROPIC) ||
    modelId !== (cfg.data?.modelId ?? '') ||
    apiKey.length > 0 ||
    (isOllama && baseUrl !== (cfg.data?.baseUrl ?? 'http://localhost:11434'));

  const keyFits = savedKeyFits(cfg.data, provider);
  const otherProvider = provider !== (cfg.data?.provider ?? AssistProviderENUM.ANTHROPIC);
  // Without a model svc keeps the saved one, which is of the vendor or server from before.
  const modelMissing = !modelId && (otherProvider || isOllama || Boolean(cfg.data?.modelId));
  // Another vendor also needs its own key when one is already saved.
  const incompleteSwitch = modelMissing || (!isOllama && otherProvider && hasKey && !apiKey);

  return (
    <div className="flex flex-col gap-6 p-6">
      <UnsavedForm active={dirty} />
      <PageHeader
        title={t('assist.title')}
        description={t('assist.subtitle')}
      />
      <RefreshFailed query={cfg} />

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
          } catch (err: unknown) {
            push({ variant: 'error', title: t('assist.failedToUpdate'), description: refusalReasonOf(err, t) });
          }
        }}
        className="max-w-2xl space-y-4"
      >
        <label className="block">
          <span className="text-sm font-medium text-fg">{t('assist.providerLabel')}</span>
          <Select
            data-testid="provider-select"
            className="mt-1"
            value={provider}
            onChange={(e) => {
              setProvider(e.target.value as AssistProviderENUM);
              setModelId('');
              setApiKey('');
              setRotating(false);
            }}
          >
            <option value={AssistProviderENUM.ANTHROPIC}>{t('assist.providerAnthropic')}</option>
            <option value={AssistProviderENUM.OPENAI}>{t('assist.providerOpenai')}</option>
            <option value={AssistProviderENUM.OLLAMA}>{t('assist.providerOllamaLocal')}</option>
          </Select>
        </label>

        {isOllama && (
          <label className="block">
            <span className="text-sm font-medium text-fg">{t('assist.ollamaBaseUrlLabel')}</span>
            <Input
              type="text"
              data-testid="baseurl-input"
              className="mt-1"
              value={baseUrl}
              onChange={(e) => { setBaseUrl(e.target.value); setModelId(''); }}
              placeholder="http://localhost:11434"
            />
          </label>
        )}

        <label className="block">
          <span className="text-sm font-medium text-fg">{t('assist.modelLabel')}</span>
          {isOllama ? (
            <Select
              data-testid="model-select"
              className="mt-1"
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
            </Select>
          ) : (
            <Select
              data-testid="model-select"
              className="mt-1"
              value={modelId}
              onChange={(e) => setModelId(e.target.value)}
            >
              <option value="">{t('assist.pickModel')}</option>
              {models.data?.filter((m) => m.provider === provider).map((m) => (
                <option key={m.id} value={m.id}>
                  {t('assist.modelOption', {
                    label: m.label,
                    inPrice: formatPricePerMTok(m.inputPricePerMTok),
                    outPrice: formatPricePerMTok(m.outputPricePerMTok),
                  })}
                </option>
              ))}
            </Select>
          )}
        </label>

        {!isOllama && (
          <div className="block">
            <span className="text-sm font-medium text-fg">{t('assist.apiKeyLabel')}</span>
            {keyFits && !rotating ? (
              <div className="mt-1 flex items-center gap-2">
                <Input
                  className="flex-1"
                  value="••••••••••"
                  readOnly
                  aria-label={t('assist.apiKeyMaskedAriaLabel')}
                />
                <SecondaryButton
                  type="button"
                  onClick={() => setRotating(true)}
                >
                  {t('assist.rotateKey')}
                </SecondaryButton>
              </div>
            ) : (
              <Input
                type="password"
                autoComplete="new-password"
                data-testid="apikey-input"
                className="mt-1"
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                placeholder={keyFits || !provider ? t('assist.apiKeyNewPlaceholder') : API_KEY_PLACEHOLDER[provider]}
                aria-label={t('assist.apiKeyAriaLabel')}
              />
            )}
            {hasKey && !keyFits && (
              <p className="mt-1 text-xs text-muted-fg">{t('assist.newKeyNeeded')}</p>
            )}
          </div>
        )}

        <EditsOf query={cfg}>
          <SaveButton
            type="submit"
            disabled={!dirty || incompleteSwitch || update.isPending}
          >
            {update.isPending ? t('assist.saving') : t('common:actions.save')}
          </SaveButton>
        </EditsOf>
      </form>
    </div>
  );
}
