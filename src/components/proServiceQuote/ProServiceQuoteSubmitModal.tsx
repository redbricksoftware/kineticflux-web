import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { proServiceQuotesApi } from '../../api/proServiceQuotes';
import type { PreviewProServiceQuoteDTO } from '@kineticflux/shared-dto/pro-service-quote/dto/preview-pro-service-quote.dto';

interface Props {
  open: boolean;
  orgId: string;
  flowId: string;
  onClose: () => void;
  onSubmitted: (quoteId: string) => void;
}

export function ProServiceQuoteSubmitModal({
  open,
  orgId,
  flowId,
  onClose,
  onSubmitted,
}: Props) {
  const { t } = useTranslation('runs');
  const [headline, setHeadline] = useState('');
  const [narrative, setNarrative] = useState('');
  const [orgNotes, setOrgNotes] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const {
    data: preview = null,
    isError: previewFailed,
  } = useQuery({
    queryKey: ['proServiceQuotePreview', orgId, flowId],
    queryFn: () => proServiceQuotesApi.preview(orgId, flowId),
    enabled: open,
  });

  // Populate the editable fields from the fetched preview, and clear any stale
  // submit error when the modal opens — both via adjust-during-render rather
  // than an effect. Sentinels start undefined/false so a cache hit still syncs.
  const [syncedPreview, setSyncedPreview] = useState<
    PreviewProServiceQuoteDTO | undefined
  >(undefined);
  if (preview && preview !== syncedPreview) {
    setSyncedPreview(preview);
    setHeadline(preview.headlineSummary);
    setNarrative(preview.narrative);
  }
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setError(null);
  }

  if (!open) return null;
  if (previewFailed) {
    return (
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t('proServiceQuote.modal.title')}
        className="fixed inset-0 z-50 flex items-center justify-center bg-black/40"
      >
        <div className="bg-white rounded-lg p-6 max-w-md w-full">
          <p className="text-red-600 mb-4">{t('proServiceQuote.modal.previewError')}</p>
          <div className="flex justify-end">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 border rounded"
            >
              {t('proServiceQuote.modal.close')}
            </button>
          </div>
        </div>
      </div>
    );
  }
  if (!preview) return <div role="dialog" aria-label={t('proServiceQuote.modal.loadingAriaLabel')}>{t('proServiceQuote.modal.loading')}</div>;

  const onSubmit = async () => {
    setSubmitting(true);
    setError(null);
    try {
      const created = await proServiceQuotesApi.submit(orgId, flowId, {
        minutesLow: preview.minutesLow,
        minutesHigh: preview.minutesHigh,
        headlineSummary: headline,
        narrative,
        conversationSummary: preview.conversationSummary ?? undefined,
        orgNotes: orgNotes || undefined,
      });
      onSubmitted(created.id);
    } catch (err: unknown) {
      const axiosErr = err as { response?: { status?: number; data?: { code?: string } } };
      if (
        axiosErr?.response?.status === 409 &&
        axiosErr?.response?.data?.code === 'ps_request_active'
      ) {
        setError(t('proServiceQuote.modal.errorAlreadyPending'));
      } else {
        setError(t('proServiceQuote.modal.errorGeneric'));
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-label="Request pro services"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40"
    >
      <div className="bg-white rounded-lg p-6 max-w-2xl w-full">
        <h2 className="text-xl font-semibold mb-4">{t('proServiceQuote.modal.title')}</h2>
        <p className="text-sm text-gray-600 mb-4">
          {t('proServiceQuote.modal.estimate')}{' '}
          <strong>
            {t('proServiceQuote.modal.estimateMin', { low: preview.minutesLow, high: preview.minutesHigh })}
          </strong>
          {preview.costLow !== null && preview.costHigh !== null && (
            <>
              {' '}
              •{' '}
              <strong>
                {t('proServiceQuote.modal.estimateCost', { low: preview.costLow, high: preview.costHigh })}
              </strong>
            </>
          )}
        </p>
        <label className="block mb-3">
          <span className="block text-sm font-medium">
            {t('proServiceQuote.modal.headlineLabel', { length: headline.length })}
          </span>
          <input
            value={headline}
            onChange={(e) => setHeadline(e.target.value)}
            maxLength={240}
            className="w-full border rounded px-2 py-1"
          />
        </label>
        <label className="block mb-3">
          <span className="block text-sm font-medium">{t('proServiceQuote.modal.narrativeLabel')}</span>
          <textarea
            value={narrative}
            onChange={(e) => setNarrative(e.target.value)}
            rows={6}
            className="w-full border rounded px-2 py-1"
          />
        </label>
        <label className="block mb-3">
          <span className="block text-sm font-medium">{t('proServiceQuote.modal.notesLabel')}</span>
          <textarea
            value={orgNotes}
            onChange={(e) => setOrgNotes(e.target.value)}
            rows={3}
            className="w-full border rounded px-2 py-1"
          />
        </label>
        {error && <p className="text-red-600 mb-3">{error}</p>}
        <div className="flex justify-end gap-2">
          <button onClick={onClose} className="px-4 py-2 border rounded">
            {t('proServiceQuote.modal.cancel')}
          </button>
          <button
            onClick={onSubmit}
            disabled={submitting}
            className="px-4 py-2 bg-blue-600 text-white rounded"
          >
            {submitting ? t('proServiceQuote.modal.submitting') : t('proServiceQuote.modal.submit')}
          </button>
        </div>
      </div>
    </div>
  );
}
