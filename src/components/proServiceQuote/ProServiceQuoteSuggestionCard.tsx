import { useTranslation } from 'react-i18next';
import { PrimaryButton } from '@/components/ui';

interface Props {
  reason: string;
  onRequest: () => void;
}

export function ProServiceQuoteSuggestionCard({ reason, onRequest }: Props) {
  const { t } = useTranslation('runs');
  return (
    <div className="border-l-4 border-blue-500 bg-blue-50 p-4 my-2 rounded">
      <h3 className="font-semibold">{t('proServiceQuote.suggestion.title')}</h3>
      <p className="text-sm my-2">{reason}</p>
      <PrimaryButton
        type="button"
        onClick={onRequest}
      >
        {t('proServiceQuote.suggestion.requestButton')}
      </PrimaryButton>
    </div>
  );
}
