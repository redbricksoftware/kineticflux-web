import { AlertTriangle } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { FLOW_CHANGED_MEANWHILE, unsavedChangesIn } from '../lib/unsavedChanges';
import { humanizeAssistError } from '../humanizeAssistError';
import { WarningBlock } from './WarningBlock';

export function ErrorBlock({ code, message }: { code: string; message: string }) {
  const { t } = useTranslation('assist');
  // svc has only this kind of block for it, but the turn did not fail, and our text says all of it.
  if (code === 'unwired_multi_node_flow') return <WarningBlock code={code} />;
  const unsaved = code === FLOW_CHANGED_MEANWHILE ? unsavedChangesIn(message, t) : undefined;
  return (
    <div className="rounded-md border border-destructive/40 bg-destructive/10 p-2.5 text-xs text-destructive">
      <div className="flex items-center gap-1.5 font-medium">
        <AlertTriangle size={12} aria-hidden="true" />
        <span>{humanizeAssistError(code, t)}</span>
      </div>
      {unsaved ? (
        <>
          <div className="mt-1">{t('unsaved.title')}</div>
          <ul className="list-disc pl-4">
            {unsaved.map((change, i) => <li key={i}>{change}</li>)}
          </ul>
        </>
      ) : (
        <div className="mt-1 text-[10px] text-destructive/80">
          {code}: {message}
        </div>
      )}
    </div>
  );
}
