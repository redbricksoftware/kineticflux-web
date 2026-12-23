import { useState } from 'react';
import { useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { AssistProviderENUM } from '@kineticflux/shared-dto/enums/assistProvider.enum';
import type {
  AssistOrgConfigViewDTO,
  UpdateAssistOrgConfigDTO,
} from '@kineticflux/shared-dto/assist/assistOrgConfig.entity';
import { useOrgAssistModels, useOrgOllamaModels } from '@/api/assistConfig';
import { API_KEY_PLACEHOLDER, savedKeyFits } from '@/lib/assistProviderKey';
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
  ErrorMessage,
  UnsavedWork,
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
  const models = useOrgAssistModels(orgId);
  const [provider, setProvider] = useState<AssistProviderENUM>(
    (initial.provider as AssistProviderENUM) ?? AssistProviderENUM.ANTHROPIC,
  );
  const [modelId, setModelId] = useState<string>(initial.modelId ?? '');
  const [apiKey, setApiKey] = useState<string>('');
  const [baseUrl, setBaseUrl] = useState<string>(initial.baseUrl ?? 'http://localhost:11434');
  const [rotating, setRotating] = useState(false);
  const [maxRuns, setMaxRuns] = useState<string>(
    initial.autonomyMaxSelfDrivenRuns?.toString() ?? '',
  );
  const [maxLoopSeconds, setMaxLoopSeconds] = useState<string>(
    initial.autonomyMaxLoopWallClockMs != null
      ? Math.round(initial.autonomyMaxLoopWallClockMs / 1000).toString()
      : '',
  );

  const isOllama = provider === AssistProviderENUM.OLLAMA;
  // Debounce the baseUrl so the Ollama probe doesn't fire per-keystroke
  const debouncedBaseUrl = useDebouncedValue(baseUrl, 400);
  const ollamaModels = useOrgOllamaModels(orgId, debouncedBaseUrl, isOllama);

  const apiKeyModels = (models.data ?? []).filter((m) => m.provider === provider);

  // Sync form fields from the `initial` prop (adjust during render, not an
  // effect): re-syncs whenever `initial` is a new reference and converges.
  const [syncedInitial, setSyncedInitial] = useState(initial);
  if (initial !== syncedInitial) {
    setSyncedInitial(initial);
    setProvider((initial.provider as AssistProviderENUM) ?? AssistProviderENUM.ANTHROPIC);
    setModelId(initial.modelId ?? '');
    setBaseUrl(initial.baseUrl ?? 'http://localhost:11434');
    setMaxRuns(initial.autonomyMaxSelfDrivenRuns?.toString() ?? '');
    setMaxLoopSeconds(
      initial.autonomyMaxLoopWallClockMs != null
        ? Math.round(initial.autonomyMaxLoopWallClockMs / 1000).toString()
        : '',
    );
  }

  const initialMaxRuns = initial.autonomyMaxSelfDrivenRuns?.toString() ?? '';
  const initialMaxLoopSeconds =
    initial.autonomyMaxLoopWallClockMs != null
      ? Math.round(initial.autonomyMaxLoopWallClockMs / 1000).toString()
      : '';

  const dirty =
    provider !== ((initial.provider as AssistProviderENUM) ?? AssistProviderENUM.ANTHROPIC) ||
    modelId !== (initial.modelId ?? '') ||
    apiKey.length > 0 ||
    (isOllama && baseUrl !== (initial.baseUrl ?? 'http://localhost:11434')) ||
    maxRuns !== initialMaxRuns ||
    maxLoopSeconds !== initialMaxLoopSeconds;

  const keyFits = savedKeyFits(initial, provider);
  // Another vendor needs its own key when one is already saved.
  const incompleteSwitch =
    !isOllama && provider !== ((initial.provider as AssistProviderENUM) ?? AssistProviderENUM.ANTHROPIC) && initial.hasApiKey && !apiKey;

  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        try {
          await onSubmit({
            provider,
            modelId,
            apiKey: (!isOllama && apiKey) ? apiKey : undefined,
            baseUrl: isOllama ? baseUrl : undefined,
            autonomyMaxSelfDrivenRuns: maxRuns === '' ? null : parseInt(maxRuns, 10),
            autonomyMaxLoopWallClockMs: maxLoopSeconds === '' ? null : parseInt(maxLoopSeconds, 10) * 1000,
          });
        } catch {
          // Parent's onSubmit already surfaced the error toast (WEB-BUG-009)
          // and rethrows purely as a signal to skip the success-only side
          // effects below — swallow it here so it doesn't also surface as an
          // unhandled promise rejection.
          return;
        }
        setApiKey('');
        setRotating(false);
      }}
      className="space-y-4"
    >
      <UnsavedWork active={dirty} />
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
            setApiKey('');
            setRotating(false);
          }}
        >
          <option value={AssistProviderENUM.ANTHROPIC}>{t('assist.orgConfig.form.provider.anthropic')}</option>
          <option value={AssistProviderENUM.OPENAI}>{t('assist.orgConfig.form.provider.openai')}</option>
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
            {apiKeyModels.map((m) => (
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
        {dirty && !modelId && <ErrorMessage>{t('assist.orgConfig.form.model.required')}</ErrorMessage>}
      </Field>

      {!isOllama && (
        <Field>
          <Label>{t('assist.orgConfig.form.apiKey')}</Label>
          {keyFits && !rotating ? (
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
              autoComplete="new-password"
              data-testid="apikey-input"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder={keyFits
                ? t('assist.orgConfig.form.apiKey.newPlaceholder')
                : API_KEY_PLACEHOLDER[provider]}
            />
          )}
          {initial.hasApiKey && !keyFits && (
            <p className="mt-1 text-xs text-muted-fg">{t('assist.orgConfig.form.apiKey.newKeyNeeded')}</p>
          )}
        </Field>
      )}

      <Field>
        <Label>{t('assist.orgConfig.form.maxAutonomousTestRuns')}</Label>
        <Input
          type="number"
          min={1}
          max={10}
          data-testid="autonomy-runs"
          value={maxRuns}
          onChange={(e) => setMaxRuns(e.target.value)}
          placeholder="3"
        />
      </Field>

      <Field>
        <Label>{t('assist.orgConfig.form.maxAutonomousLoopSeconds')}</Label>
        <Input
          type="number"
          min={30}
          max={300}
          data-testid="autonomy-seconds"
          value={maxLoopSeconds}
          onChange={(e) => setMaxLoopSeconds(e.target.value)}
          placeholder="120"
        />
      </Field>

      <SaveButton disabled={!dirty || !modelId || incompleteSwitch || isPending}>
        {t('assist.orgConfig.form.save')}
      </SaveButton>
    </form>
  );
}
