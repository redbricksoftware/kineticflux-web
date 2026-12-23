import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { proServiceQuotesAdminApi } from '@/api/proServiceQuotes';
import type {
  ProServiceQuoteSettingsRead,
} from '@kineticflux/shared-dto/pro-service-quote/dto/update-settings.dto';
import type {
  ComponentIntegrationMinutesRead,
} from '@kineticflux/shared-dto/pro-service-quote/dto/upsert-component-integration-minutes.dto';
import { messageFor } from '@/lib/httpError';
import { showSaved } from '@/api/showSaved';
import { useAlertStore } from '@/stores/alertStore';
import {
  PageHeader,
  Section,
  SaveButton,
  SecondaryButton,
  Input,
  Field,
  Label,
  Description,
  Table,
  TableHead,
  TableBody,
  TableRow,
  TableHeader,
  TableCell,
  EmptyState,
  LoadingState,
  LoadFailed,
  RefreshFailed,
  Text,
  EditsOf,
  UnsavedForm,
} from '@/components/ui';

const SETTINGS_QUERY_KEY = ['proServiceQuoteSettings'];

export function ProServiceQuoteSettingsPage() {
  const { t } = useTranslation('admin');
  const queryClient = useQueryClient();
  const pushAlert = useAlertStore((s) => s.push);
  const [rateLow, setRateLow] = useState('');
  const [rateHigh, setRateHigh] = useState('');
  const [webhookUrl, setWebhookUrl] = useState('');
  const [webhookSecret, setWebhookSecret] = useState('');
  const [testResult, setTestResult] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);

  const query = useQuery({
    queryKey: SETTINGS_QUERY_KEY,
    queryFn: async () => {
      const [s, m] = await Promise.all([
        proServiceQuotesAdminApi.getSettings(),
        proServiceQuotesAdminApi.listMinutes(),
      ]);
      return { settings: s, components: m.items };
    },
  });
  const { data, isPending: queryPending } = query;
  const settings = data?.settings ?? null;
  const components: ComponentIntegrationMinutesRead[] = data?.components ?? [];

  // Populate the editable fields from the fetched settings (adjust during
  // render): re-syncs whenever settings is a new reference (incl. after a save
  // invalidates the query) and converges. Sentinel starts undefined so a
  // cache hit on first render still syncs.
  const [syncedSettings, setSyncedSettings] = useState<
    ProServiceQuoteSettingsRead | undefined
  >(undefined);
  if (settings && settings !== syncedSettings) {
    setSyncedSettings(settings);
    setRateLow(settings.defaultRateLowPerHour ?? '');
    setRateHigh(settings.defaultRateHighPerHour ?? '');
    setWebhookUrl(settings.webhookUrl ?? '');
  }

  const saveSettings = async () => {
    setSaving(true);
    try {
      await proServiceQuotesAdminApi.putSettings({
        defaultRateLowPerHour: rateLow.trim() || null,
        defaultRateHighPerHour: rateHigh.trim() || null,
        webhookUrl: webhookUrl.trim() || null,
        webhookSecret: webhookSecret || undefined, // never shown, so blank is not a wish to clear it
      });
      setWebhookSecret('');
      showSaved<NonNullable<typeof data>>(queryClient, SETTINGS_QUERY_KEY, (old) => ({
        ...old,
        settings: { ...old.settings, defaultRateLowPerHour: rateLow.trim() || null, defaultRateHighPerHour: rateHigh.trim() || null, webhookUrl: webhookUrl.trim() || null },
      }));
      await queryClient.invalidateQueries({ queryKey: SETTINGS_QUERY_KEY });
    } catch (err: unknown) {
      pushAlert({ variant: 'error', title: messageFor(err, t) });
    } finally {
      setSaving(false);
    }
  };

  const sendTest = async () => {
    setTesting(true);
    setTestResult(t('quoteSettings.testResult.sending'));
    try {
      const r = await proServiceQuotesAdminApi.testWebhook();
      setTestResult(
        r.status === 'ok'
          ? t('quoteSettings.testResult.ok', { statusCode: r.statusCode })
          : t('quoteSettings.testResult.failed', {
              detail: r.detail ?? t('quoteSettings.testResult.unknownDetail'),
            }),
      );
    } catch {
      setTestResult(t('quoteSettings.testResult.requestError'));
    } finally {
      setTesting(false);
    }
  };

  if (queryPending) return <LoadingState label={t('quoteSettings.loading')} />;
  if (!settings) return <LoadFailed query={query} title={t('quoteSettings.loadError')} />;

  const isDirty =
    rateLow !== (settings.defaultRateLowPerHour ?? '') ||
    rateHigh !== (settings.defaultRateHighPerHour ?? '') ||
    webhookUrl !== (settings.webhookUrl ?? '') ||
    webhookSecret !== '';

  return (
    <div className="p-6 max-w-3xl space-y-8">
      <UnsavedForm active={isDirty} />
      <PageHeader title={t('quoteSettings.page.title')} />
      <RefreshFailed query={query} />

      <Section title={t('quoteSettings.singletonConfig.title')}>
        <div className="space-y-3">
          <Field>
            <Label htmlFor="rate-low">{t('quoteSettings.rateLowLabel')}</Label>
            <Input
              id="rate-low"
              value={rateLow}
              onChange={(e) => setRateLow(e.target.value)}
              placeholder={t('quoteSettings.rateLowPlaceholder')}
            />
          </Field>
          <Field>
            <Label htmlFor="rate-high">{t('quoteSettings.rateHighLabel')}</Label>
            <Input
              id="rate-high"
              value={rateHigh}
              onChange={(e) => setRateHigh(e.target.value)}
              placeholder={t('quoteSettings.rateHighPlaceholder')}
            />
          </Field>
          <Field>
            <Label htmlFor="webhook-url">{t('quoteSettings.webhookUrlLabel')}</Label>
            <Input
              id="webhook-url"
              value={webhookUrl}
              onChange={(e) => setWebhookUrl(e.target.value)}
              placeholder="https://…"
              className="w-80"
            />
          </Field>
          <Field>
            <Label htmlFor="webhook-secret">{t('quoteSettings.webhookSecretLabel')}</Label>
            <Input
              id="webhook-secret"
              type="password"
              autoComplete="new-password"
              value={webhookSecret}
              onChange={(e) => setWebhookSecret(e.target.value)}
              placeholder={t('quoteSettings.webhookSecretPlaceholder')}
            />
            <Description>{t('quoteSettings.webhookSecretHelp')}</Description>
          </Field>
          <Text className="text-sm">
            {t('quoteSettings.hasSecret')}{' '}
            <strong>{settings.hasWebhookSecret ? t('quoteSettings.hasSecretYes') : t('quoteSettings.hasSecretNo')}</strong>
          </Text>
        </div>
        <div className="flex items-center gap-3 mt-4">
          <EditsOf query={query}>
            <SaveButton
              type="button"
              onClick={() => void saveSettings()}
              disabled={saving}
            >
              {saving ? t('quoteSettings.saving') : t('quoteSettings.save')}
            </SaveButton>
          </EditsOf>
          <SecondaryButton
            type="button"
            onClick={() => void sendTest()}
            disabled={!settings.hasWebhookSecret || testing}
          >
            {t('quoteSettings.sendTestWebhook')}
          </SecondaryButton>
          {testResult && <Text className="text-sm">{testResult}</Text>}
        </div>
      </Section>

      <Section title={t('quoteSettings.componentMinutes.title')}>
        {components.length === 0 ? (
          <EmptyState title={t('quoteSettings.componentMinutes.empty')} />
        ) : (
          <Table>
            <TableHead>
              <TableRow>
                <TableHeader>{t('quoteSettings.componentMinutes.column.component')}</TableHeader>
                <TableHeader>{t('quoteSettings.componentMinutes.column.low')}</TableHeader>
                <TableHeader>{t('quoteSettings.componentMinutes.column.high')}</TableHeader>
              </TableRow>
            </TableHead>
            <TableBody>
              {components.map((c) => (
                <TableRow key={c.componentName}>
                  <TableCell>{c.componentName}</TableCell>
                  <TableCell>{c.minutesLow}</TableCell>
                  <TableCell>{c.minutesHigh}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
        <Text className="text-xs mt-2">
          {t('quoteSettings.componentMinutes.apiNote')}
        </Text>
      </Section>
    </div>
  );
}
