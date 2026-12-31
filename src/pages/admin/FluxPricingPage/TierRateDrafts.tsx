import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useDeleteTierRateDraft, useTierRateDrafts, type TierRateDraft } from '@/api/flux/useFluxPricing';
import {
  DangerConfirmDialog,
  LoadFailed,
  LoadingState,
  RefreshFailed,
  SecondaryButton,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Text,
} from '@/components/ui';
import { dateTimeOrNull } from '@/lib/format/dateTime';
import { httpStatusOf, messageFor } from '@/lib/httpError';
import { useAlertStore } from '@/stores/alertStore';

interface Props {
  /** The draft that is in the form. */
  editingId: string | undefined;
  /** While the draft in the form is saved or published. */
  disabled: boolean;
  onEdit: (draft: TierRateDraft) => void;
  onDeleted: (id: string) => void;
}

/** The rate cards that are saved and not published: to go on with one, or to free its version (web-032-02). */
export function TierRateDrafts({ editingId, disabled, onEdit, onDeleted }: Props) {
  const { t } = useTranslation('flux');
  const pushAlert = useAlertStore((s) => s.push);
  const drafts = useTierRateDrafts();
  const remove = useDeleteTierRateDraft();
  const [asked, setAsked] = useState<TierRateDraft | null>(null);
  const nameOf = (draft: TierRateDraft) => ({ tier: t(`tierKey.${draft.tierKey}`), version: draft.version });

  function handleDelete(draft: TierRateDraft) {
    remove.mutate(draft.id, {
      onSuccess: () => onDeleted(draft.id),
      onError: (err) => {
        // Somebody else has deleted it.
        if (httpStatusOf(err) === 404) onDeleted(draft.id);
        else pushAlert({ variant: 'error', title: messageFor(err, t) });
      },
      onSettled: () => setAsked(null),
    });
  }

  return (
    <section aria-label={t('pricing.drafts.title')} className="space-y-3">
      <Text className="font-medium text-fg">{t('pricing.drafts.title')}</Text>
      <RefreshFailed query={drafts} />
      {drafts.isPending && <LoadingState label={t('common:status.loading')} />}
      {drafts.isError && !drafts.data && <LoadFailed query={drafts} title={t('pricing.drafts.couldNotLoad')} />}
      {drafts.data?.length === 0 && <Text className="text-sm text-muted-fg">{t('pricing.drafts.empty')}</Text>}
      {!!drafts.data?.length && (
        <Table dense>
          <TableHead>
            <TableRow>
              <TableHeader>{t('pricing.form.tierKey')}</TableHeader>
              <TableHeader>{t('pricing.form.version')}</TableHeader>
              <TableHeader>{t('pricing.form.model')}</TableHeader>
              <TableHeader>{t('pricing.drafts.createdAt')}</TableHeader>
              <TableHeader>
                <span className="sr-only">{t('pricing.drafts.actions')}</span>
              </TableHeader>
            </TableRow>
          </TableHead>
          <TableBody>
            {drafts.data.map((draft) => (
              <TableRow key={draft.id}>
                <TableCell>{t(`tierKey.${draft.tierKey}`)}</TableCell>
                <TableCell>{draft.version}</TableCell>
                <TableCell>{`${draft.provider} / ${draft.modelSlug}`}</TableCell>
                <TableCell>{dateTimeOrNull(draft.createdAt)}</TableCell>
                <TableCell>
                  <div className="flex justify-end gap-2">
                    <SecondaryButton
                      type="button"
                      aria-label={t('pricing.drafts.editNamed', nameOf(draft))}
                      aria-current={draft.id === editingId || undefined}
                      disabled={disabled}
                      onClick={() => onEdit(draft)}
                    >
                      {t('pricing.drafts.edit')}
                    </SecondaryButton>
                    <SecondaryButton type="button" disabled={disabled} aria-label={t('pricing.drafts.deleteNamed', nameOf(draft))} onClick={() => setAsked(draft)}>
                      {t('pricing.drafts.delete')}
                    </SecondaryButton>
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
      {asked && (
        <DangerConfirmDialog
          open
          onClose={() => setAsked(null)}
          onConfirm={() => handleDelete(asked)}
          busy={remove.isPending}
          title={t('pricing.drafts.deleteNamed', nameOf(asked))}
          description={t('pricing.drafts.deleteBody')}
          confirmLabel={t('pricing.drafts.delete')}
          cancelLabel={t('common:actions.cancel')}
        />
      )}
    </section>
  );
}
