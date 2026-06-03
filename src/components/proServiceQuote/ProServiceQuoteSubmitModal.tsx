import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { proServiceQuotesApi } from '../../api/proServiceQuotes';
import type { PreviewProServiceQuoteDTO } from '@kineticflux/shared-dto/pro-service-quote/dto/preview-pro-service-quote.dto';
import {
  FormDialog,
  SaveButton,
  CancelButton,
  LoadingState,
  Banner,
  Field,
  Label,
  Input,
  Textarea,
} from '@/components/ui';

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
    // The preview is computed at request time from the current flow graph; it
    // doesn't change between re-opens within the same session. 5 min staleTime
    // prevents a re-fetch on every modal open (W7).
    staleTime: 5 * 60 * 1_000,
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

  const onSubmit = async () => {
    if (!preview) return;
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

  if (previewFailed) {
    return (
      <FormDialog
        open={open}
        onClose={onClose}
        title={t('proServiceQuote.modal.title')}
        footer={
          <CancelButton type="button" onClick={onClose}>
            {t('proServiceQuote.modal.close')}
          </CancelButton>
        }
        size="md"
      >
        <Banner intent="danger" role="alert">
          {t('proServiceQuote.modal.previewError')}
        </Banner>
      </FormDialog>
    );
  }

  if (!preview) {
    return (
      <FormDialog
        open={open}
        onClose={onClose}
        title={t('proServiceQuote.modal.title')}
        footer={null}
        size="md"
      >
        <LoadingState label={t('proServiceQuote.modal.loading')} />
      </FormDialog>
    );
  }

  return (
    <FormDialog
      open={open}
      onClose={onClose}
      title={t('proServiceQuote.modal.title')}
      description={
        <span>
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
        </span>
      }
      footer={
        <>
          <CancelButton type="button" onClick={onClose} disabled={submitting}>
            {t('proServiceQuote.modal.cancel')}
          </CancelButton>
          <SaveButton
            type="button"
            onClick={() => void onSubmit()}
            disabled={submitting}
          >
            {submitting ? t('proServiceQuote.modal.submitting') : t('proServiceQuote.modal.submit')}
          </SaveButton>
        </>
      }
      size="2xl"
    >
      <div className="space-y-4">
        <Field>
          <Label htmlFor="psq-headline">
            {t('proServiceQuote.modal.headlineLabel', { length: headline.length })}
          </Label>
          <Input
            id="psq-headline"
            value={headline}
            onChange={(e) => setHeadline(e.target.value)}
            maxLength={240}
          />
        </Field>
        <Field>
          <Label htmlFor="psq-narrative">{t('proServiceQuote.modal.narrativeLabel')}</Label>
          <Textarea
            id="psq-narrative"
            value={narrative}
            onChange={(e) => setNarrative(e.target.value)}
            rows={6}
          />
        </Field>
        <Field>
          <Label htmlFor="psq-notes">{t('proServiceQuote.modal.notesLabel')}</Label>
          <Textarea
            id="psq-notes"
            value={orgNotes}
            onChange={(e) => setOrgNotes(e.target.value)}
            rows={3}
          />
        </Field>
        {error && (
          <Banner intent="danger" role="alert">
            {error}
          </Banner>
        )}
      </div>
    </FormDialog>
  );
}
