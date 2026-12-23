import { useState } from 'react';
import { useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { refusalReasonOf } from '@/lib/httpError';
import { QuoteStatusENUM } from '@kineticflux/shared-dto/enums/quote-status.enum';
import { QuoteCloseReasonENUM } from '@kineticflux/shared-dto/enums/quote-close-reason.enum';
import { useAlertStore } from '@/stores/alertStore';
import {
  useAdminProServiceQuote,
  usePatchAdminProServiceQuote,
} from '@/api/proServiceQuotes/useProServiceQuotes';
import {
  PageHeader,
  PrimaryButton,
  SaveButton,
  AppLink,
  Select,
  Textarea,
  Field,
  Label,
  LoadingState,
  LoadFailed,
  Heading,
  Text,
  RefreshFailed,
  EditsOf,
  UnsavedForm,
} from '@/components/ui';

export function AdminQuoteDetailPage() {
  const { t } = useTranslation('admin');
  const { id } = useParams<{ id: string }>();

  const query = useAdminProServiceQuote(id);
  const { data: quote, isLoading } = query;
  const patchQuote = usePatchAdminProServiceQuote();

  // Seed the editable admin-notes textarea from the loaded quote without a
  // set-state-in-effect. The sentinel starts undefined so the first
  // mount-with-data sync is not skipped (see adjust-state-during-render note).
  const [adminNotes, setAdminNotes] = useState('');
  const [syncedFor, setSyncedFor] = useState<string | undefined>(undefined);
  if (quote && syncedFor !== quote.id) {
    setSyncedFor(quote.id);
    setAdminNotes(quote.adminNotes ?? '');
  }

  const transition = (status: QuoteStatusENUM, closeReason?: QuoteCloseReasonENUM) => {
    if (!id) return;
    patchQuote.mutate(
      { id, body: { status, ...(closeReason ? { closeReason } : {}) } },
      {
        onError: (err) => {
          useAlertStore.getState().push({
            variant: 'error',
            title: t('quotes.detail.transitionError'),
            description: refusalReasonOf(err, t),
          });
        },
      },
    );
  };

  const saveAdminNotes = () => {
    if (!id) return;
    patchQuote.mutate(
      { id, body: { adminNotes } },
      {
        onError: (err) => {
          useAlertStore.getState().push({
            variant: 'error',
            title: t('quotes.detail.saveNotesError'),
            description: refusalReasonOf(err, t),
          });
        },
      },
    );
  };

  if (isLoading) {
    return <LoadingState label={t('quotes.detail.loading')} />;
  }

  if (!quote) {
    return (
      <div className="p-6">
        <LoadFailed query={query} title={t('quotes.detail.error')} />
        <AppLink href="/admin/quotes" className="mt-2 inline-block text-sm">
          {t('quotes.detail.back')}
        </AppLink>
      </div>
    );
  }

  const saving = patchQuote.isPending;

  return (
    <div className="p-6 max-w-3xl">
      <RefreshFailed query={query} />
      <PageHeader title={quote.headlineSummary} />
      <Text className="mb-1">
        {t('quotes.detail.status')} <strong>{t(`quoteStatus.${quote.status}`)}</strong>
      </Text>
      <Text className="mb-4">
        {t('quotes.detail.org')} {quote.organizationId}
        {quote.organizationName ? ` (${quote.organizationName})` : ''}
      </Text>
      <Text className="mb-4">
        {t('quotes.detail.estimate')}{' '}
        <strong>
          {t('quotes.detail.estimateRange', { low: quote.estimatedMinutesLow, high: quote.estimatedMinutesHigh })}
        </strong>
      </Text>
      <Heading level={2} className="mt-4 mb-1">{t('quotes.detail.narrative')}</Heading>
      <pre className="whitespace-pre-wrap text-sm mb-4 bg-muted p-3 rounded">
        {quote.narrative}
      </pre>
      <div className="flex flex-wrap gap-2 mb-4">
        {quote.status === QuoteStatusENUM.OPEN && (
          <PrimaryButton
            type="button"
            onClick={() => transition(QuoteStatusENUM.IN_PROGRESS)}
            disabled={saving}
          >
            {t('quotes.detail.markInProgress')}
          </PrimaryButton>
        )}
        {quote.status !== QuoteStatusENUM.CLOSED && (
          <Select
            data-acts-at-once
            onChange={(e) => {
              const val = e.target.value as QuoteCloseReasonENUM;
              if (val) transition(QuoteStatusENUM.CLOSED, val);
            }}
            disabled={saving}
            defaultValue=""
          >
            <option value="" disabled>
              {t('quotes.detail.closeAs')}
            </option>
            <option value={QuoteCloseReasonENUM.RESOLVED}>{t('quotes.detail.closeResolved')}</option>
            <option value={QuoteCloseReasonENUM.REJECTED_BY_ADMIN}>{t('quotes.detail.closeRejected')}</option>
          </Select>
        )}
      </div>
      <Heading level={2} className="mt-4 mb-1">{t('quotes.detail.adminNotes')}</Heading>
      <Field>
        <UnsavedForm active={adminNotes !== (quote.adminNotes ?? '')} />
        <Label htmlFor="admin-notes" className="sr-only">{t('quotes.detail.adminNotes')}</Label>
        <Textarea
          id="admin-notes"
          value={adminNotes}
          onChange={(e) => setAdminNotes(e.target.value)}
          rows={4}
        />
      </Field>
      <EditsOf query={query}>
        <SaveButton
          type="button"
          className="mt-2"
          onClick={saveAdminNotes}
          disabled={saving}
        >
          {saving ? t('quotes.detail.saving') : t('quotes.detail.saveAdminNotes')}
        </SaveButton>
      </EditsOf>
    </div>
  );
}
