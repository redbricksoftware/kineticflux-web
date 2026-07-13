//
// Lazy per-(locale, namespace) resource loading for i18next (WEB-PERF-002).
// import.meta.glob makes Vite emit one hashed, immutable chunk per JSON file,
// fetched only when i18next asks for that (lng, ns) pair.

const bundles = import.meta.glob('./resources/*/*.json', { import: 'default' });

export const CORE_NAMESPACES = ['common', 'errors', 'auth'] as const;

export const CANVAS_NAMESPACES = [
  'canvas',
  'components',
  'flow-io',
  'template-picker',
] as const;

// Namespaces the ALWAYS-MOUNTED AppShell chrome (Sidebar, banners, global
// dialogs) consumes beyond CORE_NAMESPACES. Authenticated boot blocks on these
// so the shell never suspends into a blank/fallback on first paint; the
// drift-guard test in __tests__/shellNamespaces.test.ts keeps this list honest.
export const SHELL_NAMESPACES = [
  'flows',
  'admin',
  'settings',
  'platform',
  'org-assist',
  'vault',
  'canvas',
  'consent',
  'notifications',
] as const;

export const ALL_NAMESPACES = [
  'common',
  'flows',
  'runs',
  'settings',
  'admin',
  'assist',
  'errors',
  'vault',
  'auth',
  'canvas',
  'flow-io',
  'platform',
  'platform-connector-vendor-health',
  'platform-cost-usage',
  'platform-queue-health',
  'platform-webhook-deliverability',
  'template-picker',
  'components',
  'assist-settings',
  'org-assist',
  'consent',
  'flux',
  'notifications',
  'oauth-consent',
  'mcp-servers',
] as const;

export async function loadResource(lng: string, ns: string): Promise<object> {
  const loader = bundles[`./resources/${lng}/${ns}.json`];
  if (!loader) {
    throw new Error(`i18n: no resource bundle for ${lng}/${ns}`);
  }
  return (await loader()) as object;
}
