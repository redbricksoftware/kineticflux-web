import { useTranslation } from 'react-i18next';
import { CancelButton } from '@/components/ui';

interface ZodIssue {
  path: string[];
  message: string;
  code: string;
}

interface Props {
  nodeId: string;
  fieldName: string | null;
  zodIssues: ZodIssue[];
  onJumpToNode: (nodeId: string) => void;
}

export function ZodValidationBanner({ nodeId, fieldName, zodIssues, onJumpToNode }: Props) {
  const { t } = useTranslation('admin');
  return (
    <div role="alert" className="rounded border border-red-400 bg-red-50 p-3 text-sm">
      <p>
        {t('templateEditor.zodError.message', {
          nodeId,
          field: fieldName ? ` (${fieldName})` : '',
        })}
      </p>
      <ul className="mt-1 list-disc pl-5">
        {zodIssues.map((iss, i) => (
          <li key={i}>
            {iss.path.join('.')}: {iss.message}
          </li>
        ))}
      </ul>
      <CancelButton
        type="button"
        className="mt-2 text-xs underline"
        onClick={() => onJumpToNode(nodeId)}
      >
        {t('templateEditor.zodError.jumpToNode')}
      </CancelButton>
    </div>
  );
}
