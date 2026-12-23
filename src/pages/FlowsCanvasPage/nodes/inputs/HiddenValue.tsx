import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { HIDDEN_BY_SVC } from '@/lib/hiddenBySvc';

/** Says in words what the mark of svc means. `children` shows the value if only a part of it is hidden. */
export function HiddenValue({ value, children }: { value: unknown; children: ReactNode }) {
  const { t } = useTranslation('canvas');
  if (value === HIDDEN_BY_SVC) return <p className="text-xs italic text-muted-fg">{t('input.hidden.all')}</p>;
  return (
    <>
      {children}
      <p className="text-[10px] text-muted-fg">{t('input.hidden.part', { mark: HIDDEN_BY_SVC })}</p>
    </>
  );
}
