import { useEffect, useState } from 'react';
import { proServiceQuotesAdminApi } from '@/api/proServiceQuotes';
import type {
  ProServiceQuoteSettingsRead,
} from '@kineticflux/shared-dto/dist/pro-service-quote/dto/update-settings.dto';
import type {
  ComponentIntegrationMinutesRead,
} from '@kineticflux/shared-dto/dist/pro-service-quote/dto/upsert-component-integration-minutes.dto';

export function ProServiceQuoteSettingsPage() {
  const [settings, setSettings] = useState<ProServiceQuoteSettingsRead | null>(null);
  const [rateLow, setRateLow] = useState('');
  const [rateHigh, setRateHigh] = useState('');
  const [webhookUrl, setWebhookUrl] = useState('');
  const [webhookSecret, setWebhookSecret] = useState('');
  const [testResult, setTestResult] = useState<string | null>(null);
  const [components, setComponents] = useState<ComponentIntegrationMinutesRead[]>([]);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);

  const refresh = async () => {
    const [s, m] = await Promise.all([
      proServiceQuotesAdminApi.getSettings(),
      proServiceQuotesAdminApi.listMinutes(),
    ]);
    setSettings(s);
    setRateLow(s.defaultRateLowPerHour ?? '');
    setRateHigh(s.defaultRateHighPerHour ?? '');
    setWebhookUrl(s.webhookUrl ?? '');
    setComponents(m.items);
  };

  useEffect(() => {
    refresh();
  }, []);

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
      await refresh();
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

  if (!settings) return <div className="p-6 text-gray-500">Loading…</div>;

  return (
    <div className="p-6 max-w-3xl space-y-8">
      <h1 className="text-2xl font-semibold">Pro-service quotes — settings</h1>

      <section>
        <h2 className="text-lg font-semibold mb-3">Singleton config</h2>
        <div className="space-y-3">
          <label className="flex items-center gap-2">
            <span className="text-sm font-medium w-40">Default rate low ($/hr)</span>
            <input
              value={rateLow}
              onChange={(e) => setRateLow(e.target.value)}
              placeholder="e.g. 150.00"
              className="border rounded px-2 py-1 text-sm"
            />
          </label>
          <label className="flex items-center gap-2">
            <span className="text-sm font-medium w-40">Default rate high ($/hr)</span>
            <input
              value={rateHigh}
              onChange={(e) => setRateHigh(e.target.value)}
              placeholder="e.g. 250.00"
              className="border rounded px-2 py-1 text-sm"
            />
          </label>
          <label className="flex items-center gap-2">
            <span className="text-sm font-medium w-40">Webhook URL</span>
            <input
              value={webhookUrl}
              onChange={(e) => setWebhookUrl(e.target.value)}
              placeholder="https://…"
              className="border rounded px-2 py-1 text-sm w-80"
            />
          </label>
          <div>
            <label className="flex items-start gap-2">
              <span className="text-sm font-medium w-40 pt-1">Webhook secret</span>
              <div>
                <input
                  type="password"
                  value={webhookSecret}
                  onChange={(e) => setWebhookSecret(e.target.value)}
                  placeholder="Leave blank to keep current"
                  className="border rounded px-2 py-1 text-sm"
                />
                <p className="text-xs text-gray-500 mt-1">
                  Current secret is never shown; leave blank to keep.
                </p>
              </div>
            </label>
            <p className="text-sm text-gray-600 mt-1 ml-40 pl-2">
              Has secret: <strong>{settings.hasWebhookSecret ? 'yes' : 'no'}</strong>
            </p>
          </div>
        </div>
        <div className="flex items-center gap-3 mt-4">
          <button
            onClick={saveSettings}
            disabled={saving}
            className="px-4 py-1.5 border rounded text-sm hover:bg-gray-50"
          >
            {saving ? 'Saving…' : 'Save'}
          </button>
          <button
            onClick={sendTest}
            disabled={!settings.hasWebhookSecret || testing}
            className="px-4 py-1.5 border rounded text-sm hover:bg-gray-50 disabled:opacity-40"
          >
            Send test webhook
          </button>
          {testResult && <span className="text-sm">{testResult}</span>}
        </div>
      </section>

      <section>
        <h2 className="text-lg font-semibold mb-3">Component minutes</h2>
        {components.length === 0 ? (
          <p className="text-sm text-gray-500">No component minutes configured yet.</p>
        ) : (
          <table className="w-full border text-sm">
            <thead className="bg-gray-50">
              <tr>
                <th className="text-left px-3 py-2">Component</th>
                <th className="text-left px-3 py-2">Low</th>
                <th className="text-left px-3 py-2">High</th>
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
          To add or edit a row, use the API. A dropdown editor is planned as a follow-up.
        </p>
      </section>
    </div>
  );
}
