import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AssistProviderENUM } from '@kineticflux/shared-dto/enums/assistProvider.enum';
import type { AssistModelEntry } from '@/api/assistConfig';
import { formatPricePerMTok } from '@/i18n/formatters';
import { API_KEY_PLACEHOLDER, savedKeyFits } from '@/lib/assistProviderKey';
import type { AssistUserConfigViewDTO } from '@kineticflux/shared-dto/assist/assistUserConfig.dto';
import {
  SaveButton,
  SecondaryButton,
  Select,
  Input,
  Field,
  Label,
  Banner,
  UnsavedForm,
} from '@/components/ui';

interface Props {
  initial: AssistUserConfigViewDTO;
  models: AssistModelEntry[];
  isPending?: boolean;
  isRemoving?: boolean;
  onSubmit: (values: {
    provider: AssistProviderENUM;
    modelId: string;
    apiKey: string | undefined;
    baseUrl: string | undefined;
  }) => Promise<void>;
  onRemove: () => Promise<void>;
}

export function MyAssistKeyForm({
  initial,
  models,
  isPending = false,
  isRemoving = false,
  onSubmit,
  onRemove,
}: Props) {
  const { t } = useTranslation('assist-settings');

  const [provider, setProvider] = useState<AssistProviderENUM>(
    (initial.provider as AssistProviderENUM) ?? AssistProviderENUM.ANTHROPIC,
  );
  const [modelId, setModelId] = useState<string>(initial.modelId ?? '');
  const [apiKey, setApiKey] = useState<string>('');
  const [baseUrl, setBaseUrl] = useState<string>(
    initial.baseUrl ?? 'http://localhost:11434',
  );
  const [rotating, setRotating] = useState(false);

  // Adjust-during-render sync: re-seed form fields whenever the loaded config
  // reference changes (e.g. after a save that returns a new object).
  const [syncedInitial, setSyncedInitial] = useState(initial);
  if (initial !== syncedInitial) {
    setSyncedInitial(initial);
    setProvider((initial.provider as AssistProviderENUM) ?? AssistProviderENUM.ANTHROPIC);
    setModelId(initial.modelId ?? '');
    setBaseUrl(initial.baseUrl ?? 'http://localhost:11434');
    // Never prefill apiKey — user must always type it
  }

  const isOllama = provider === AssistProviderENUM.OLLAMA;

  const dirty =
    provider !== ((initial.provider as AssistProviderENUM) ?? AssistProviderENUM.ANTHROPIC) ||
    modelId !== (initial.modelId ?? '') ||
    apiKey.length > 0 ||
    (isOllama && baseUrl !== (initial.baseUrl ?? 'http://localhost:11434'));

  const keyFits = savedKeyFits(initial, provider);
  // Another vendor needs its own model and, when a key is already saved, its own key.
  const incompleteSwitch =
    !isOllama && provider !== ((initial.provider as AssistProviderENUM) ?? AssistProviderENUM.ANTHROPIC) && (!modelId || (initial.hasApiKey && !apiKey));

  const hasConfig = initial.hasApiKey || initial.provider != null;

  return (
    <div className="space-y-6">
      <UnsavedForm active={dirty} />
      {/* Status banner */}
      {initial.hasApiKey ? (
        <Banner intent="success">{t('status.usingOwnKey')}</Banner>
      ) : (
        <Banner intent="info">{t('status.usingWorkspaceDefault')}</Banner>
      )}

      <form
        onSubmit={async (e) => {
          e.preventDefault();
          try {
            await onSubmit({
              provider,
              modelId,
              apiKey: (!isOllama && apiKey) ? apiKey : undefined,
              baseUrl: isOllama ? baseUrl : undefined,
            });
          } catch {
            // Parent's onSubmit already surfaced the error toast
            // (WEB-BUG-010) and rethrows purely as a signal to skip the
            // success-only side effects below — swallow it here so it
            // doesn't also surface as an unhandled promise rejection.
            return;
          }
          setApiKey('');
          setRotating(false);
        }}
        className="space-y-4"
      >
        <Field>
          <Label>{t('form.provider')}</Label>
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
            <option value={AssistProviderENUM.ANTHROPIC}>
              {t('form.provider.anthropic')}
            </option>
            <option value={AssistProviderENUM.OPENAI}>
              {t('form.provider.openai')}
            </option>
            <option value={AssistProviderENUM.OLLAMA}>
              {t('form.provider.ollama')}
            </option>
          </Select>
        </Field>

        {isOllama && (
          <Field>
            <Label>{t('form.baseUrl')}</Label>
            <Input
              type="text"
              data-testid="baseurl-input"
              value={baseUrl}
              onChange={(e) => setBaseUrl(e.target.value)}
              placeholder={t('form.baseUrl.placeholder')}
            />
          </Field>
        )}

        <Field>
          <Label>{t('form.model')}</Label>
          {isOllama ? (
            <Input
              type="text"
              data-testid="modelid-input"
              value={modelId}
              onChange={(e) => setModelId(e.target.value)}
              placeholder={t('form.model.placeholder')}
            />
          ) : (
            <Select
              data-testid="model-select"
              value={modelId}
              onChange={(e) => setModelId(e.target.value)}
            >
              <option value="">{t('form.model.pickModel')}</option>
              {models
                .filter((m) => m.provider === provider)
                .map((m) => (
                  <option key={m.id} value={m.id}>
                    {t('form.modelOption', {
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
            <Label>{t('form.apiKey')}</Label>
            {keyFits && !rotating ? (
              <div className="mt-1 flex items-center gap-2">
                <Input
                  value="••••••••••"
                  readOnly
                  aria-label={t('form.apiKey.maskedPlaceholder')}
                  className="flex-1"
                />
                <SecondaryButton
                  type="button"
                  onClick={() => setRotating(true)}
                >
                  {t('form.apiKey.rotate')}
                </SecondaryButton>
              </div>
            ) : (
              <Input
                type="password"
                autoComplete="new-password"
                data-testid="apikey-input"
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                placeholder={API_KEY_PLACEHOLDER[provider]}
              />
            )}
            {initial.hasApiKey && !keyFits && (
              <p className="mt-1 text-xs text-muted-fg">{t('form.apiKey.newKeyNeeded')}</p>
            )}
          </Field>
        )}

        <SaveButton disabled={!dirty || incompleteSwitch || isPending || isRemoving}>
          {t('save')}
        </SaveButton>
      </form>

      {hasConfig && (
        <div className="border-t border-zinc-950/10 dark:border-white/10 pt-4">
          <SecondaryButton
            type="button"
            data-testid="remove-button"
            disabled={isRemoving || isPending}
            onClick={() => void onRemove()}
          >
            {t('remove')}
          </SecondaryButton>
        </div>
      )}
    </div>
  );
}
