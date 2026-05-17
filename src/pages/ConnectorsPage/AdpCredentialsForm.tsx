import { useRef, useState } from 'react';
import { ChevronDown, ChevronRight, Paperclip } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';

// Mirror the class-validator regexes on AdpMTLSOAuth2CredentialsDTO so users
// see errors before submit. Server-side validation remains authoritative.
// Cert: -----BEGIN CERTIFICATE-----...-----END CERTIFICATE-----
const CERT_PEM_RE =
  /-----BEGIN CERTIFICATE-----[\s\S]+-----END CERTIFICATE-----/;
// Key: -----BEGIN (RSA |EC |ENCRYPTED )?PRIVATE KEY-----...-----END ...
const KEY_PEM_RE =
  /-----BEGIN (?:RSA |EC |ENCRYPTED )?PRIVATE KEY-----[\s\S]+-----END (?:RSA |EC |ENCRYPTED )?PRIVATE KEY-----/;

interface AdpCredentialsFormProps {
  value: Record<string, unknown>;
  onChange: (next: Record<string, unknown>) => void;
}

export function AdpCredentialsForm({ value, onChange }: AdpCredentialsFormProps) {
  const { t } = useTranslation('settings');
  const certFileRef = useRef<HTMLInputElement>(null);
  const keyFileRef = useRef<HTMLInputElement>(null);
  const [advancedOpen, setAdvancedOpen] = useState(false);

  const clientId = (value.clientId as string | undefined) ?? '';
  const clientSecret = (value.clientSecret as string | undefined) ?? '';
  const certificatePem = (value.certificatePem as string | undefined) ?? '';
  const privateKeyPem = (value.privateKeyPem as string | undefined) ?? '';
  const tokenUrl = (value.tokenUrl as string | undefined) ?? '';

  function update(patch: Record<string, unknown>) {
    onChange({ ...value, ...patch });
  }

  async function onCertFile(file: File) {
    const text = await file.text();
    update({ certificatePem: text });
  }

  async function onKeyFile(file: File) {
    const text = await file.text();
    update({ privateKeyPem: text });
  }

  const certError =
    certificatePem && !CERT_PEM_RE.test(certificatePem)
      ? t('connectors.form.adp.certificatePemError')
      : null;
  const keyError =
    privateKeyPem && !KEY_PEM_RE.test(privateKeyPem)
      ? t('connectors.form.adp.privateKeyPemError')
      : null;
  const tokenUrlError =
    tokenUrl && !tokenUrl.startsWith('https://')
      ? t('connectors.form.adp.tokenUrlError')
      : null;

  return (
    <div className="flex flex-col gap-4">
      <Section title={t('connectors.form.adp.credentialsSection')}>
        <Field id="adp-client-id" label={t('connectors.form.adp.clientIdLabel')}>
          <Input
            id="adp-client-id"
            type="password"
            value={clientId}
            onChange={(e) => update({ clientId: e.target.value })}
            placeholder="••••••••"
            autoComplete="off"
          />
        </Field>
        <Field id="adp-client-secret" label={t('connectors.form.adp.clientSecretLabel')}>
          <Input
            id="adp-client-secret"
            type="password"
            value={clientSecret}
            onChange={(e) => update({ clientSecret: e.target.value })}
            placeholder="••••••••"
            autoComplete="off"
          />
        </Field>
      </Section>

      <Section title={t('connectors.form.adp.mtlsSection')}>
        <Field
          id="adp-certificate-pem"
          label={t('connectors.form.adp.certificatePemLabel')}
          error={certError}
          hint={t('connectors.form.adp.certificatePemHint')}
        >
          <textarea
            id="adp-certificate-pem"
            value={certificatePem}
            onChange={(e) => update({ certificatePem: e.target.value })}
            rows={6}
            className="rounded-md border border-input bg-background px-3 py-2 text-xs font-mono focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            placeholder="-----BEGIN CERTIFICATE-----"
          />
          <input
            ref={certFileRef}
            type="file"
            data-testid="adp-cert-file"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (certFileRef.current) certFileRef.current.value = '';
              if (f) void onCertFile(f);
            }}
          />
          <button
            type="button"
            onClick={() => certFileRef.current?.click()}
            className="inline-flex items-center gap-1 self-start rounded border border-border px-2 py-1 text-xs"
          >
            <Paperclip size={12} aria-hidden="true" />
            {t('connectors.form.adp.uploadCert')}
          </button>
        </Field>

        <Field
          id="adp-private-key-pem"
          label={t('connectors.form.adp.privateKeyPemLabel')}
          error={keyError}
          hint={t('connectors.form.adp.privateKeyPemHint')}
        >
          <textarea
            id="adp-private-key-pem"
            value={privateKeyPem}
            onChange={(e) => update({ privateKeyPem: e.target.value })}
            rows={6}
            className="rounded-md border border-input bg-background px-3 py-2 text-xs font-mono focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            placeholder="-----BEGIN RSA PRIVATE KEY-----"
          />
          <input
            ref={keyFileRef}
            type="file"
            data-testid="adp-key-file"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (keyFileRef.current) keyFileRef.current.value = '';
              if (f) void onKeyFile(f);
            }}
          />
          <button
            type="button"
            onClick={() => keyFileRef.current?.click()}
            className="inline-flex items-center gap-1 self-start rounded border border-border px-2 py-1 text-xs"
          >
            <Paperclip size={12} aria-hidden="true" />
            {t('connectors.form.adp.uploadKey')}
          </button>
        </Field>
      </Section>

      <button
        type="button"
        onClick={() => setAdvancedOpen((v) => !v)}
        aria-expanded={advancedOpen}
        className="flex items-center gap-1 text-xs font-medium text-muted-fg hover:text-fg self-start"
      >
        {advancedOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
        {t('connectors.form.adp.advancedSection')}
      </button>

      {advancedOpen && (
        <div className="flex flex-col gap-3 pl-4 border-l border-border">
          <Field
            id="adp-token-url"
            label={t('connectors.form.adp.tokenUrlLabel')}
            error={tokenUrlError}
            hint={t('connectors.form.adp.tokenUrlHint')}
          >
            <Input
              id="adp-token-url"
              value={tokenUrl}
              onChange={(e) => update({ tokenUrl: e.target.value || undefined })}
              placeholder="https://accounts.adp.com/auth/oauth/v2/token"
              autoComplete="off"
            />
          </Field>
        </div>
      )}
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <h4 className="text-[11px] font-medium uppercase tracking-wide text-muted-fg">{title}</h4>
      {children}
    </section>
  );
}

function Field({
  id,
  label,
  error,
  hint,
  children,
}: {
  id: string;
  label: string;
  error?: string | null;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      {children}
      {error && <p className={cn('text-xs text-destructive')}>{error}</p>}
      {!error && hint && <p className="text-xs text-muted-fg">{hint}</p>}
    </div>
  );
}
