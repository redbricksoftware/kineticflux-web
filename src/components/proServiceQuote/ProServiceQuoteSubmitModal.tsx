import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { proServiceQuotesApi } from '../../api/proServiceQuotes';
import { useFlow } from '@/api/flows/useFlow';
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

const previewsKey = (orgId: string, flowId: string) => ['proServiceQuotePreview', orgId, flowId];

/** svc allows one open request per flow. */
function isAlreadyPending(err: unknown): boolean {
  const response = (err as { response?: { status?: number; data?: { code?: string } } } | null)?.response;
  return response?.status === 409 && response.data?.code === 'ps_request_active';
}

export function ProServiceQuoteSubmitModal({
  open,
  orgId,
  flowId,
  onClose,
  onSubmitted,
}: Props) {
  const { t } = useTranslation('runs');
  const qc = useQueryClient();
  const [ownHeadline, setHeadline] = useState<string | null>(null);
  const [ownNarrative, setNarrative] = useState<string | null>(null);
  const [orgNotes, setOrgNotes] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // The estimate is made from the published version, or from the draft of a flow that was never published.
  // Every save makes a new version, so this key never leads to the estimate of another graph (web-010-04).
  const { data: flow, isError: flowFailed } = useFlow(open ? orgId : '', flowId);
  const versionId = flow?.publishedVersionId ?? flow?.draftVersionId;
  const {
    data: preview = null,
    error: previewError,
  } = useQuery({
    queryKey: [...previewsKey(orgId, flowId), versionId],
    queryFn: () => proServiceQuotesApi.preview(orgId, flowId),
    enabled: open && Boolean(versionId),
    staleTime: 5 * 60 * 1_000,
    retry: false, // each one is a paid call of the model
  });
  const previewFailed = previewError !== null || flowFailed;

  // What the user typed, or null: then the drafted text is shown.
  const headline = ownHeadline ?? preview?.headlineSummary ?? '';
  const narrative = ownNarrative ?? preview?.narrative ?? '';

  // Clear a submit error of before when the modal opens (adjust-during-render).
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
      // What is asked next is about another request, if svc allows one.
      qc.removeQueries({ queryKey: previewsKey(orgId, flowId) });
      setHeadline(null);
      setNarrative(null);
      setOrgNotes('');
      onSubmitted(created.id);
    } catch (err: unknown) {
      setError(t(isAlreadyPending(err) ? 'proServiceQuote.modal.errorAlreadyPending' : 'proServiceQuote.modal.errorGeneric'));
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
          {t(isAlreadyPending(previewError) ? 'proServiceQuote.modal.errorAlreadyPending' : 'proServiceQuote.modal.previewError')}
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
