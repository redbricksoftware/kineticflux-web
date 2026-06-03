import { useState } from 'react';
import { useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { AssistProviderENUM } from '@kineticflux/shared-dto/enums/assistProvider.enum';
import type {
  AssistOrgConfigViewDTO,
  UpdateAssistOrgConfigDTO,
} from '@kineticflux/shared-dto/assist/assistOrgConfig.entity';
import { useAssistModels, useOrgOllamaModels } from '@/api/assistConfig';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { formatPricePerMTok } from '@/i18n/formatters';
import {
  SaveButton,
  SecondaryButton,
  Select,
  Input,
  Field,
  Label,
  Banner,
} from '@/components/ui';

interface Props {
  initial: AssistOrgConfigViewDTO;
  onSubmit: (body: UpdateAssistOrgConfigDTO) => Promise<void>;
  /** Whether the parent's mutateAsync is in flight — disables the save button. */
  isPending?: boolean;
}

export function OrgKeyForm({ initial, onSubmit, isPending = false }: Props) {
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
  // Debounce the baseUrl so the Ollama probe doesn't fire per-keystroke
  const debouncedBaseUrl = useDebouncedValue(baseUrl, 400);
  const ollamaModels = useOrgOllamaModels(orgId, debouncedBaseUrl, isOllama);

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
        // success side-effects only — parent's onSubmit throws on error
        setApiKey('');
        setRotating(false);
      }}
      className="space-y-4"
    >
      {!initial.hasApiKey && !isOllama && (
        <Banner intent="warning">
          {t('assist.orgConfig.form.noKeyWarning')}
        </Banner>
      )}

      <Field>
        <Label>{t('assist.orgConfig.form.provider')}</Label>
        <Select
          data-testid="provider-select"
          value={provider}
          onChange={(e) => {
            setProvider(e.target.value as AssistProviderENUM);
            setModelId('');
          }}
        >
          <option value={AssistProviderENUM.ANTHROPIC}>{t('assist.orgConfig.form.provider.anthropic')}</option>
          <option value={AssistProviderENUM.OLLAMA}>{t('assist.orgConfig.form.provider.ollama')}</option>
        </Select>
      </Field>

      {isOllama && (
        <Field>
          <Label>{t('assist.orgConfig.form.ollamaBaseUrl')}</Label>
          <Input
            type="text"
            data-testid="baseurl-input"
            value={baseUrl}
            onChange={(e) => { setBaseUrl(e.target.value); setModelId(''); }}
            placeholder="http://localhost:11434"
          />
        </Field>
      )}

      <Field>
        <Label>{t('assist.orgConfig.form.model')}</Label>
        {isOllama ? (
          <Select
            data-testid="model-select"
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
          </Select>
        ) : (
          <Select
            data-testid="model-select"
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
          </Select>
        )}
      </Field>

      {!isOllama && (
        <Field>
          <Label>{t('assist.orgConfig.form.apiKey')}</Label>
          {initial.hasApiKey && !rotating ? (
            <div className="mt-1 flex items-center gap-2">
              <Input
                value="••••••••••"
                readOnly
                aria-label={t('assist.orgConfig.form.apiKey.masked')}
                className="flex-1"
              />
              <SecondaryButton
                type="button"
                onClick={() => setRotating(true)}
              >
                {t('assist.orgConfig.form.apiKey.rotate')}
              </SecondaryButton>
            </div>
          ) : (
            <Input
              type="password"
              autoComplete="off"
              data-testid="apikey-input"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder={initial.hasApiKey
                ? t('assist.orgConfig.form.apiKey.newPlaceholder')
                : t('assist.orgConfig.form.apiKey.placeholder')}
            />
          )}
        </Field>
      )}

      <SaveButton disabled={!dirty || isPending}>
        {t('assist.orgConfig.form.save')}
      </SaveButton>
    </form>
  );
}
