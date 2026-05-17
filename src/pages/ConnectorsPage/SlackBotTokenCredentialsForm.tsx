import { useTranslation } from 'react-i18next';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';

// Mirror the class-validator regex on SlackBotTokenCredentialsDTO so users see
// errors before submit. Server-side validation remains authoritative.
// Regex: /^xoxb-[A-Za-z0-9-]+$/ with Length(20, 2048).
const BOT_TOKEN_RE = /^xoxb-[A-Za-z0-9-]+$/;

interface SlackBotTokenCredentialsFormProps {
  value: Record<string, unknown>;
  onChange: (next: Record<string, unknown>) => void;
}

export function SlackBotTokenCredentialsForm({
  value,
  onChange,
}: SlackBotTokenCredentialsFormProps) {
  const { t } = useTranslation('settings');

  const botToken = (value.botToken as string | undefined) ?? '';

  function update(patch: Record<string, unknown>) {
    onChange({ ...value, ...patch });
  }

  const botTokenError =
    botToken && !BOT_TOKEN_RE.test(botToken) ? t('connectors.form.slack.botTokenError') : null;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="slack-bot-token">{t('connectors.form.slack.botTokenLabel')}</Label>
        <Input
          id="slack-bot-token"
          type="password"
          value={botToken}
          onChange={(e) => update({ botToken: e.target.value })}
          placeholder={t('connectors.form.slack.botTokenPlaceholder')}
          autoComplete="off"
        />
        {botTokenError && <p className={cn('text-xs text-destructive')}>{botTokenError}</p>}
        <p className="text-xs text-muted-fg">{t('connectors.form.slack.helpHint')}</p>
      </div>
    </div>
  );
}
