// Vendor-specific display-name overrides for cases where the generic title-case
// fallback below mangles the brand (e.g. 'openai' → 'Openai' instead of 'OpenAI').
const VENDOR_LABEL_OVERRIDES: Record<string, string> = {
  openai: 'OpenAI',
  elevenlabs: 'ElevenLabs',
  sendgrid: 'SendGrid',
  smtp: 'SMTP',
  postgres: 'PostgreSQL',
  mysql: 'MySQL',
  mssql: 'Microsoft SQL Server',
};

const LEGACY_SUPPORTS_IN_CANVAS_CREATE = [
  'adp', 's3', 'sftp', 'stripe',
  'hubspot', 'pipedrive', 'calendly', 'azure-blob', 'salesforce', 'anthropic',
  'openai', 'ollama', 'cohere', 'deepgram', 'elevenlabs',
  'twilio', 'aws-sns', 'discord',
  'sendgrid', 'smtp',
  'postgres', 'mysql', 'mssql',
  'slack',
];

export function getConnectorVendorLabel(vendor: string, vendorDisplayName?: string): string {
  if (vendorDisplayName) return vendorDisplayName;
  const override = VENDOR_LABEL_OVERRIDES[vendor];
  if (override) return override;
  return vendor
    .split(/[_\-\s]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

export function supportsInCanvasCreate(vendor: string, fromCatalog?: boolean): boolean {
  return fromCatalog ?? LEGACY_SUPPORTS_IN_CANVAS_CREATE.includes(vendor);
}
