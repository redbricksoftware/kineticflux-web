import { AlertTriangle } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { humanizeAssistError } from '../humanizeAssistError';

export function ErrorBlock({ code, message }: { code: string; message: string }) {
  const { t } = useTranslation('assist');
  return (
    <div className="rounded-md border border-destructive/40 bg-destructive/10 p-2.5 text-xs text-destructive">
      <div className="flex items-center gap-1.5 font-medium">
        <AlertTriangle size={12} aria-hidden="true" />
        <span>{humanizeAssistError(code, t)}</span>
      </div>
      <div className="mt-1 text-[10px] text-destructive/80">
        {code}: {message}
      </div>
    </div>
  );
}
