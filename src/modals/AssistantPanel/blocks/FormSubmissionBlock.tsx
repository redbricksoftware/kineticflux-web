import { Check } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { AssistFormSubmissionValues } from '../../../api/assist/types';

export function FormSubmissionBlock({ values }: { values: AssistFormSubmissionValues }) {
  const { t } = useTranslation('assist');
  const summary = Object.keys(values).join(', ') || t('panel.formSubmission.empty');
  return (
    <div className="text-xs text-green-700 bg-green-50 border border-green-200 rounded p-2 flex items-center gap-1">
      <Check size={12} aria-hidden="true" />
      {t('panel.formSubmission.submitted', { summary })}
    </div>
  );
}
