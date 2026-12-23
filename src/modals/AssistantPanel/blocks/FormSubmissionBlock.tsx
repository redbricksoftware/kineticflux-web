import { Check } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { AssistFormSubmissionValues, AssistConfirmationSubmission } from '../../../api/assist/types';

export function FormSubmissionBlock({
  values,
}: {
  values: AssistFormSubmissionValues | AssistConfirmationSubmission;
}) {
  const { t } = useTranslation('assist');
  const text =
    '__confirmation' in values
      ? t(values.confirmed ? 'panel.confirmation.confirmed' : 'panel.confirmation.cancelled')
      : t('panel.formSubmission.submitted', { summary: Object.keys(values).join(', ') || t('panel.formSubmission.empty') });
  return (
    <div className="flex items-center gap-1.5 rounded-md border border-border bg-muted/40 p-2 text-xs text-muted-fg">
      <Check size={12} aria-hidden="true" className="text-[#0B4B2A] dark:text-primary-fg" />
      <span>{text}</span>
    </div>
  );
}
