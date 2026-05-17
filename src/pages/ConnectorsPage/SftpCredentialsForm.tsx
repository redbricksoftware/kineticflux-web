import { useRef, useState } from 'react';
import { Paperclip } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';

// Mirrors the regex on SftpCredentialsDTO.hostKeyFingerprint.
const HOST_KEY_FP_RE = /^SHA256:[A-Za-z0-9+/=]{32,128}$/;
const HOST_RE = /^[A-Za-z0-9.-]{1,253}$/;

type SftpAuthMode = 'password' | 'ssh_key' | 'ssh_key_with_passphrase';

const AUTH_MODES: ReadonlyArray<{ id: SftpAuthMode; key: string }> = [
  { id: 'password', key: 'connectors.form.sftp.authMode.password' },
  { id: 'ssh_key', key: 'connectors.form.sftp.authMode.sshKey' },
  { id: 'ssh_key_with_passphrase', key: 'connectors.form.sftp.authMode.sshKeyPassphrase' },
];

interface SftpCredentialsFormProps {
  value: Record<string, unknown>;
  onChange: (next: Record<string, unknown>) => void;
}

export function SftpCredentialsForm({ value, onChange }: SftpCredentialsFormProps) {
  const { t } = useTranslation('settings');
  const fileInputRef = useRef<HTMLInputElement>(null);

  const host = (value.host as string | undefined) ?? '';
  const port = value.port as number | undefined;
  const username = (value.username as string | undefined) ?? '';
  const fingerprint = (value.hostKeyFingerprint as string | undefined) ?? '';
  // authMode is semi-controlled: seeded from props, then held locally so tab
  // switches reflect immediately even when the parent doesn't echo back the
  // emitted onChange (controlled-component round-trip with stable props).
  const [authMode, setAuthMode] = useState<SftpAuthMode>(
    (value.authMode as SftpAuthMode | undefined) ?? 'password',
  );
  const password = (value.password as string | undefined) ?? '';
  const privateKey = (value.privateKey as string | undefined) ?? '';
  const passphrase = (value.passphrase as string | undefined) ?? '';

  function update(patch: Record<string, unknown>) {
    onChange({ ...value, authMode, ...patch });
  }

  function switchMode(next: SftpAuthMode) {
    setAuthMode(next);
    // Strip credentials that don't belong to the new mode so we never ship a
    // dual-auth payload to the server.
    const cleared = {
      ...value,
      authMode: next,
      password: next === 'password' ? value.password : undefined,
      privateKey:
        next === 'ssh_key' || next === 'ssh_key_with_passphrase' ? value.privateKey : undefined,
      passphrase: next === 'ssh_key_with_passphrase' ? value.passphrase : undefined,
    };
    onChange(stripUndefined(cleared));
  }

  async function onKeyFile(file: File) {
    const text = await file.text();
    update({ privateKey: text });
  }

  const hostError = host && !HOST_RE.test(host) ? t('connectors.form.sftp.hostError') : null;
  const fingerprintError =
    fingerprint && !HOST_KEY_FP_RE.test(fingerprint)
      ? t('connectors.form.sftp.fingerprintError')
      : null;

  return (
    <div className="flex flex-col gap-4">
      <section className="flex flex-col gap-3">
        <h4 className="text-[11px] font-medium uppercase tracking-wide text-muted-fg">
          {t('connectors.form.sftp.serverSection')}
        </h4>
        <Field id="sftp-host" label={t('connectors.form.sftp.hostLabel')} error={hostError}>
          <Input
            id="sftp-host"
            value={host}
            onChange={(e) => update({ host: e.target.value })}
            placeholder="sftp.example.com"
            autoComplete="off"
          />
        </Field>
        <Field id="sftp-port" label={t('connectors.form.sftp.portLabel')}>
          <Input
            id="sftp-port"
            type="number"
            min={1}
            max={65535}
            value={port ?? ''}
            placeholder="22"
            onChange={(e) => {
              const n = e.target.value === '' ? undefined : Number(e.target.value);
              update({ port: n });
            }}
          />
        </Field>
        <Field id="sftp-username" label={t('connectors.form.sftp.usernameLabel')}>
          <Input
            id="sftp-username"
            value={username}
            onChange={(e) => update({ username: e.target.value })}
            autoComplete="off"
          />
        </Field>
        <Field
          id="sftp-fingerprint"
          label={t('connectors.form.sftp.fingerprintLabel')}
          error={fingerprintError}
          hint={t('connectors.form.sftp.fingerprintHint')}
        >
          <Input
            id="sftp-fingerprint"
            value={fingerprint}
            onChange={(e) =>
              update({ hostKeyFingerprint: e.target.value || undefined })
            }
            placeholder="SHA256:abc…"
            autoComplete="off"
          />
        </Field>
      </section>

      <section className="flex flex-col gap-3">
        <h4 className="text-[11px] font-medium uppercase tracking-wide text-muted-fg">
          {t('connectors.form.sftp.authSection')}
        </h4>
        <div role="tablist" aria-label={t('connectors.form.sftp.authSection')} className="flex gap-1 rounded-md border border-border p-1">
          {AUTH_MODES.map((m) => {
            const selected = m.id === authMode;
            return (
              <button
                key={m.id}
                role="tab"
                type="button"
                aria-selected={selected}
                onClick={() => switchMode(m.id)}
                className={cn(
                  'flex-1 rounded px-2 py-1 text-xs font-medium transition-colors',
                  selected
                    ? 'bg-primary text-primary-fg'
                    : 'text-muted-fg hover:bg-muted hover:text-fg',
                )}
              >
                {t(m.key)}
              </button>
            );
          })}
        </div>

        {authMode === 'password' && (
          <Field id="sftp-password" label={t('connectors.form.sftp.passwordLabel')}>
            <Input
              id="sftp-password"
              type="password"
              value={password}
              onChange={(e) => update({ password: e.target.value })}
              autoComplete="off"
            />
          </Field>
        )}

        {(authMode === 'ssh_key' || authMode === 'ssh_key_with_passphrase') && (
          <>
            <Field id="sftp-private-key" label={t('connectors.form.sftp.privateKeyLabel')}>
              <textarea
                id="sftp-private-key"
                value={privateKey}
                onChange={(e) => update({ privateKey: e.target.value })}
                rows={6}
                className="rounded-md border border-input bg-background px-3 py-2 text-xs font-mono focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                placeholder="-----BEGIN OPENSSH PRIVATE KEY-----"
              />
              <input
                ref={fileInputRef}
                type="file"
                data-testid="sftp-private-key-file"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (fileInputRef.current) fileInputRef.current.value = '';
                  if (f) void onKeyFile(f);
                }}
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1 self-start rounded border border-border px-2 py-1 text-xs"
              >
                <Paperclip size={12} aria-hidden="true" />
                {t('connectors.form.sftp.uploadKey')}
              </button>
            </Field>
            {authMode === 'ssh_key_with_passphrase' && (
              <Field id="sftp-passphrase" label={t('connectors.form.sftp.passphraseLabel')}>
                <Input
                  id="sftp-passphrase"
                  type="password"
                  value={passphrase}
                  onChange={(e) => update({ passphrase: e.target.value })}
                  autoComplete="off"
                />
              </Field>
            )}
          </>
        )}
      </section>
    </div>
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
      {error && <p className="text-xs text-destructive">{error}</p>}
      {!error && hint && <p className="text-xs text-muted-fg">{hint}</p>}
    </div>
  );
}

function stripUndefined(obj: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) out[k] = v;
  }
  return out;
}
