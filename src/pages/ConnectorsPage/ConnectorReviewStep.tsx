import { useTranslation } from 'react-i18next';
import { Check, Loader2, X } from 'lucide-react';
import type { CatalogConnectorDTO } from '@/api/connectors';
import { Button } from '@/components/ui/button';
import { usePreviewConnectorTest } from '@/api/connectors/usePreviewConnectorTest';
import { cn } from '@/lib/utils';

interface ConnectorReviewStepProps {
  orgId: string;
  connector: CatalogConnectorDTO;
  name: string;
  credsJson?: Record<string, unknown>;
  metadata?: Record<string, unknown>;
}

export function ConnectorReviewStep({
  orgId,
  connector,
  name,
  credsJson,
  metadata,
}: ConnectorReviewStepProps) {
  const { t } = useTranslation(['settings', 'common']);
  const mutation = usePreviewConnectorTest(orgId);

  const result = mutation.data;
  const network = mutation.isError;

  function handleTest() {
    mutation.mutate({
      connectorId: connector.connectorId,
      credsJson,
      metadata,
    });
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-3 text-sm">
        <ReviewRow
          label={t('settings:connectors.form.typeLabel')}
          value={connector.displayName}
        />
        <ReviewRow label={t('common:label.name')} value={name || '—'} />
      </div>

      <div className="flex flex-col gap-2 border-t border-border pt-3">
        <Button
          type="button"
          variant="outline"
          onClick={handleTest}
          disabled={mutation.isPending}
          className="self-start"
        >
          {mutation.isPending ? (
            <>
              <Loader2 size={14} className="animate-spin" />
              {t('settings:connectors.form.testing')}
            </>
          ) : (
            t('settings:connectors.form.testConnection')
          )}
        </Button>

        {network && (
          <ResultBanner ok={false} message={t('settings:connectors.form.testNetworkError')} />
        )}
        {!network && result && (
          <ResultBanner
            ok={result.ok}
            message={
              result.ok
                ? t('settings:connectors.form.testSuccess')
                : (result.message ?? t('settings:connectors.form.testFailed'))
            }
          />
        )}
      </div>
    </div>
  );
}

function ReviewRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-4 border-b border-border pb-2 last:border-0">
      <span className="text-muted-fg">{label}</span>
      <span className="font-medium">{value}</span>
    </div>
  );
}

function ResultBanner({ ok, message }: { ok: boolean; message: string }) {
  return (
    <div
      role="status"
      className={cn(
        'flex items-start gap-2 rounded-md border p-2.5 text-xs',
        ok
          ? 'border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-900/40 dark:bg-emerald-950/40 dark:text-emerald-200'
          : 'border-destructive/40 bg-destructive/10 text-destructive',
      )}
    >
      {ok ? <Check size={14} className="mt-0.5 shrink-0" /> : <X size={14} className="mt-0.5 shrink-0" />}
      <span>{message}</span>
    </div>
  );
}
