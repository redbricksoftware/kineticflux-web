import { useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';

// Mirror the class-validator regexes on S3CredentialsDTO so users see errors
// before submit. Server-side validation remains authoritative.
const ACCESS_KEY_ID_RE = /^[A-Z0-9]{16,128}$/;
const REGION_RE = /^[a-z0-9-]{1,64}$/;
const BUCKET_RE = /^[a-z0-9][a-z0-9.-]{2,62}$/;

interface S3CredentialsFormProps {
  value: Record<string, unknown>;
  onChange: (next: Record<string, unknown>) => void;
}

export function S3CredentialsForm({ value, onChange }: S3CredentialsFormProps) {
  const { t } = useTranslation('settings');
  const [advancedOpen, setAdvancedOpen] = useState(false);

  const accessKeyId = (value.accessKeyId as string | undefined) ?? '';
  const secretAccessKey = (value.secretAccessKey as string | undefined) ?? '';
  const region = (value.region as string | undefined) ?? '';
  const bucket = (value.bucket as string | undefined) ?? '';
  const endpoint = (value.endpoint as string | undefined) ?? '';
  const forcePathStyle = (value.forcePathStyle as boolean | undefined) ?? false;

  function update(patch: Record<string, unknown>) {
    onChange({ ...value, ...patch });
  }

  const accessKeyError =
    accessKeyId && !ACCESS_KEY_ID_RE.test(accessKeyId)
      ? t('connectors.form.s3.accessKeyIdError')
      : null;
  const regionError =
    region && !REGION_RE.test(region) ? t('connectors.form.s3.regionError') : null;
  const bucketError =
    bucket && !BUCKET_RE.test(bucket) ? t('connectors.form.s3.bucketError') : null;

  return (
    <div className="flex flex-col gap-4">
      <Section title={t('connectors.form.s3.credentialsSection')}>
        <Field
          id="s3-access-key-id"
          label={t('connectors.form.s3.accessKeyIdLabel')}
          error={accessKeyError}
        >
          <Input
            id="s3-access-key-id"
            value={accessKeyId}
            onChange={(e) => update({ accessKeyId: e.target.value })}
            placeholder="AKIA…"
            autoComplete="off"
          />
        </Field>
        <Field
          id="s3-secret-access-key"
          label={t('connectors.form.s3.secretAccessKeyLabel')}
        >
          <Input
            id="s3-secret-access-key"
            type="password"
            value={secretAccessKey}
            onChange={(e) => update({ secretAccessKey: e.target.value })}
            placeholder="••••••••"
            autoComplete="off"
          />
        </Field>
      </Section>

      <Section title={t('connectors.form.s3.defaultsSection')}>
        <Field id="s3-region" label={t('connectors.form.s3.regionLabel')} error={regionError}>
          <Input
            id="s3-region"
            value={region}
            onChange={(e) => update({ region: e.target.value })}
            placeholder="us-east-1"
            autoComplete="off"
          />
        </Field>
        <Field id="s3-bucket" label={t('connectors.form.s3.bucketLabel')} error={bucketError}>
          <Input
            id="s3-bucket"
            value={bucket}
            onChange={(e) => update({ bucket: e.target.value })}
            placeholder="my-data"
            autoComplete="off"
          />
        </Field>
      </Section>

      <button
        type="button"
        onClick={() => setAdvancedOpen((v) => !v)}
        aria-expanded={advancedOpen}
        className="flex items-center gap-1 text-xs font-medium text-muted-fg hover:text-fg self-start"
      >
        {advancedOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
        {t('connectors.form.s3.advancedSection')}
      </button>

      {advancedOpen && (
        <div className="flex flex-col gap-3 pl-4 border-l border-border">
          <Field id="s3-endpoint" label={t('connectors.form.s3.endpointLabel')}>
            <Input
              id="s3-endpoint"
              value={endpoint}
              onChange={(e) => update({ endpoint: e.target.value || undefined })}
              placeholder="https://minio.internal.example.com"
              autoComplete="off"
            />
          </Field>
          <div className="flex items-center gap-2">
            <input
              type="checkbox"
              id="s3-force-path-style"
              checked={forcePathStyle}
              onChange={(e) => update({ forcePathStyle: e.target.checked })}
              className="h-4 w-4 rounded border-input accent-primary"
            />
            <Label htmlFor="s3-force-path-style" className="text-sm font-normal">
              {t('connectors.form.s3.forcePathStyleLabel')}
            </Label>
          </div>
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
  children,
}: {
  id: string;
  label: string;
  error?: string | null;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      {children}
      {error && <p className={cn('text-xs text-destructive')}>{error}</p>}
    </div>
  );
}
