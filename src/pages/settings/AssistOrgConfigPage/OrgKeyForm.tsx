import { useState } from 'react';
import { useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { AssistProviderENUM } from '@kineticflux/shared-dto/enums/assistProvider.enum';
import type {
  AssistOrgConfigViewDTO,
  UpdateAssistOrgConfigDTO,
} from '@kineticflux/shared-dto/assist/assistOrgConfig.entity';
import { useAssistModels, useOrgOllamaModels } from '@/api/assistConfig';
import { formatPricePerMTok } from '@/i18n/formatters';

interface Props {
  initial: AssistOrgConfigViewDTO;
  onSubmit: (body: UpdateAssistOrgConfigDTO) => Promise<void>;
}

export function OrgKeyForm({ initial, onSubmit }: Props) {
  const { t } = useTranslation('settings');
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

  // Sync form fields from the `initial` prop (adjust during render, not an
  // effect): re-syncs whenever `initial` is a new reference and converges.
  const [syncedInitial, setSyncedInitial] = useState(initial);
  if (initial !== syncedInitial) {
    setSyncedInitial(initial);
    setProvider((initial.provider as AssistProviderENUM) ?? AssistProviderENUM.ANTHROPIC);
    setModelId(initial.modelId ?? '');
    setBaseUrl(initial.baseUrl ?? 'http://localhost:11434');
  }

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
          {t('assist.orgConfig.form.noKeyWarning')}
        </div>
      )}

      <label className="block">
        <span className="text-sm font-medium">{t('assist.orgConfig.form.provider')}</span>
        <select
          data-testid="provider-select"
          className="mt-1 w-full border rounded px-2 py-1.5"
          value={provider}
          onChange={(e) => {
            setProvider(e.target.value as AssistProviderENUM);
            setModelId('');
          }}
        >
          <option value={AssistProviderENUM.ANTHROPIC}>{t('assist.orgConfig.form.provider.anthropic')}</option>
          <option value={AssistProviderENUM.OLLAMA}>{t('assist.orgConfig.form.provider.ollama')}</option>
        </select>
      </label>

      {isOllama && (
        <label className="block">
          <span className="text-sm font-medium">{t('assist.orgConfig.form.ollamaBaseUrl')}</span>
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
        <span className="text-sm font-medium">{t('assist.orgConfig.form.model')}</span>
        {isOllama ? (
          <select
            data-testid="model-select"
            className="mt-1 w-full border rounded px-2 py-1.5"
            value={modelId}
            onChange={(e) => setModelId(e.target.value)}
          >
            <option value="">
              {ollamaModels.isLoading
                ? t('assist.orgConfig.form.model.loading')
                : (!ollamaModels.data || ollamaModels.data.length === 0)
                  ? t('assist.orgConfig.form.model.ollamaUnavailable')
                  : t('assist.orgConfig.form.model.pickModel')}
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
            <option value="">{t('assist.orgConfig.form.model.pickModel')}</option>
            {models.data?.map((m) => (
              <option key={m.id} value={m.id}>
                {t('assist.orgConfig.form.modelOption', {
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
        <label className="block">
          <span className="text-sm font-medium">{t('assist.orgConfig.form.apiKey')}</span>
          {initial.hasApiKey && !rotating ? (
            <div className="mt-1 flex items-center gap-2">
              <input
                className="flex-1 border rounded px-2 py-1.5"
                value="••••••••••"
                readOnly
                aria-label={t('assist.orgConfig.form.apiKey.masked')}
              />
              <button
                type="button"
                onClick={() => setRotating(true)}
                className="text-sm underline"
              >
                {t('assist.orgConfig.form.apiKey.rotate')}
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
              placeholder={initial.hasApiKey
                ? t('assist.orgConfig.form.apiKey.newPlaceholder')
                : t('assist.orgConfig.form.apiKey.placeholder')}
            />
          )}
        </label>
      )}

      <button
        type="submit"
        disabled={!dirty}
        className="rounded-md bg-zinc-900 text-white px-4 py-2 disabled:opacity-50"
      >
        {t('assist.orgConfig.form.save')}
      </button>
    </form>
  );
}
