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

const SETTINGS_QUERY_KEY = ['proServiceQuoteSettings'];

export function ProServiceQuoteSettingsPage() {
  const { t } = useTranslation('admin');
  const queryClient = useQueryClient();
  const [rateLow, setRateLow] = useState('');
  const [rateHigh, setRateHigh] = useState('');
  const [webhookUrl, setWebhookUrl] = useState('');
  const [webhookSecret, setWebhookSecret] = useState('');
  const [testResult, setTestResult] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);

  const { data } = useQuery({
    queryKey: SETTINGS_QUERY_KEY,
    queryFn: async () => {
      const [s, m] = await Promise.all([
        proServiceQuotesAdminApi.getSettings(),
        proServiceQuotesAdminApi.listMinutes(),
      ]);
      return { settings: s, components: m.items };
    },
  });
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
        defaultRateLowPerHour: rateLow || undefined,
        defaultRateHighPerHour: rateHigh || undefined,
        webhookUrl: webhookUrl || undefined,
        webhookSecret: webhookSecret || undefined,
      });
      setWebhookSecret('');
      await queryClient.invalidateQueries({ queryKey: SETTINGS_QUERY_KEY });
    } finally {
      setSaving(false);
    }
  };

  const sendTest = async () => {
    setTesting(true);
    setTestResult('Sending…');
    try {
      const r = await proServiceQuotesAdminApi.testWebhook();
      setTestResult(r.status === 'ok' ? `OK (${r.statusCode})` : `Failed: ${r.detail ?? 'unknown'}`);
    } catch {
      setTestResult('Failed: request error');
    } finally {
      setTesting(false);
    }
  };

  if (!settings) return <div className="p-6 text-gray-500">{t('quoteSettings.loading')}</div>;

  return (
    <div className="p-6 max-w-3xl space-y-8">
      <h1 className="text-2xl font-semibold">{t('quoteSettings.page.title')}</h1>

      <section>
        <h2 className="text-lg font-semibold mb-3">{t('quoteSettings.singletonConfig.title')}</h2>
        <div className="space-y-3">
          <label className="flex items-center gap-2">
            <span className="text-sm font-medium w-40">{t('quoteSettings.rateLowLabel')}</span>
            <input
              value={rateLow}
              onChange={(e) => setRateLow(e.target.value)}
              placeholder="e.g. 150.00"
              className="border rounded px-2 py-1 text-sm"
            />
          </label>
          <label className="flex items-center gap-2">
            <span className="text-sm font-medium w-40">{t('quoteSettings.rateHighLabel')}</span>
            <input
              value={rateHigh}
              onChange={(e) => setRateHigh(e.target.value)}
              placeholder="e.g. 250.00"
              className="border rounded px-2 py-1 text-sm"
            />
          </label>
          <label className="flex items-center gap-2">
            <span className="text-sm font-medium w-40">{t('quoteSettings.webhookUrlLabel')}</span>
            <input
              value={webhookUrl}
              onChange={(e) => setWebhookUrl(e.target.value)}
              placeholder="https://…"
              className="border rounded px-2 py-1 text-sm w-80"
            />
          </label>
          <div>
            <label className="flex items-start gap-2">
              <span className="text-sm font-medium w-40 pt-1">{t('quoteSettings.webhookSecretLabel')}</span>
              <div>
                <input
                  type="password"
                  autoComplete="new-password"
                  value={webhookSecret}
                  onChange={(e) => setWebhookSecret(e.target.value)}
                  placeholder="Leave blank to keep current"
                  className="border rounded px-2 py-1 text-sm"
                />
                <p className="text-xs text-gray-500 mt-1">
                  {t('quoteSettings.webhookSecretHelp')}
                </p>
              </div>
            </label>
            <p className="text-sm text-gray-600 mt-1 ml-40 pl-2">
              {t('quoteSettings.hasSecret')}{' '}
              <strong>{settings.hasWebhookSecret ? t('quoteSettings.hasSecretYes') : t('quoteSettings.hasSecretNo')}</strong>
            </p>
          </div>
        </div>
        <div className="flex items-center gap-3 mt-4">
          <button
            onClick={saveSettings}
            disabled={saving}
            className="px-4 py-1.5 border rounded text-sm hover:bg-gray-50"
          >
            {saving ? t('quoteSettings.saving') : t('quoteSettings.save')}
          </button>
          <button
            onClick={sendTest}
            disabled={!settings.hasWebhookSecret || testing}
            className="px-4 py-1.5 border rounded text-sm hover:bg-gray-50 disabled:opacity-40"
          >
            {t('quoteSettings.sendTestWebhook')}
          </button>
          {testResult && <span className="text-sm">{testResult}</span>}
        </div>
      </section>

      <section>
        <h2 className="text-lg font-semibold mb-3">{t('quoteSettings.componentMinutes.title')}</h2>
        {components.length === 0 ? (
          <p className="text-sm text-gray-500">{t('quoteSettings.componentMinutes.empty')}</p>
        ) : (
          <table className="w-full border text-sm">
            <thead className="bg-gray-50">
              <tr>
                <th className="text-left px-3 py-2">{t('quoteSettings.componentMinutes.column.component')}</th>
                <th className="text-left px-3 py-2">{t('quoteSettings.componentMinutes.column.low')}</th>
                <th className="text-left px-3 py-2">{t('quoteSettings.componentMinutes.column.high')}</th>
              </tr>
            </thead>
            <tbody>
              {components.map((c) => (
                <tr key={c.componentName} className="border-t">
                  <td className="px-3 py-2">{c.componentName}</td>
                  <td className="px-3 py-2">{c.minutesLow}</td>
                  <td className="px-3 py-2">{c.minutesHigh}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <p className="text-xs text-gray-500 mt-2">
          {t('quoteSettings.componentMinutes.apiNote')}
        </p>
      </section>
    </div>
  );
}
