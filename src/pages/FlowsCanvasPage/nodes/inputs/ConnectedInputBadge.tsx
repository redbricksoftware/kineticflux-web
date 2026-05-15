import { useTranslation } from 'react-i18next';

interface Props {
  upstreamLabel: string;
  sourceHandle: string;
  onClick?: () => void;
}

export function ConnectedInputBadge({ upstreamLabel, sourceHandle, onClick }: Props) {
  const { t } = useTranslation('canvas');
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex items-center gap-1 rounded bg-blue-100 px-1.5 py-0.5 text-[10px] font-mono text-blue-900 hover:bg-blue-200 dark:bg-blue-950 dark:text-blue-200"
      title={t('input.wiredFrom', { label: upstreamLabel, handle: sourceHandle })}
    >
      {/* eslint-disable-next-line i18next/no-literal-string */}
      <span aria-hidden>↳</span>
      <span>{t('input.connectedFrom', { label: upstreamLabel, handle: sourceHandle })}</span>
    </button>
  );
}
