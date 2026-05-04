import { Check } from 'lucide-react';
import type { AssistFormSubmissionValues } from '../../../api/assist/types';

export function FormSubmissionBlock({ values }: { values: AssistFormSubmissionValues }) {
  const summary = Object.keys(values).join(', ') || '(empty)';
  return (
    <div className="text-xs text-green-700 bg-green-50 border border-green-200 rounded p-2 flex items-center gap-1">
      <Check size={12} aria-hidden="true" />
      Submitted: {summary}
    </div>
  );
}
